"""Fetch one public page on explicit request, without following redirects."""

from http.client import HTTPConnection, HTTPSConnection, HTTPException
import ipaddress
import socket
from threading import Lock
from time import monotonic, sleep
from urllib.parse import urlsplit, urlunsplit
from urllib.robotparser import RobotFileParser


USER_AGENT = "SchoolProspectEngine"
BYTE_LIMIT = 512 * 1024
REQUEST_TIMEOUT = 8
_fetch_lock = Lock()
_last_finished = 0.0


class FetchError(ValueError):
    pass


def public_address(host, port):
    addresses = list(dict.fromkeys(result[4][0] for result in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)))
    if not addresses:
        raise FetchError("The public host did not resolve.")
    for value in addresses:
        address = ipaddress.ip_address(value)
        if getattr(address, "ipv4_mapped", None):
            address = address.ipv4_mapped
        if not address.is_global or address.is_multicast or address.is_reserved:
            raise FetchError("The supplied host must resolve only to public internet addresses.")
    return addresses[0]


def download(url, address):
    parts = urlsplit(url)
    transport = HTTPSConnection if parts.scheme == "https" else HTTPConnection
    connection = transport(parts.hostname, parts.port, timeout=REQUEST_TIMEOUT)
    # Keep the original hostname for HTTP Host, SNI, and certificate validation.
    connection._create_connection = lambda remote, timeout, source: socket.create_connection(
        (address, remote[1]), timeout, source
    )
    try:
        start = monotonic()
        connection.request("GET", urlunsplit(("", "", parts.path or "/", parts.query, "")),
                           headers={"User-Agent": USER_AGENT, "Accept-Encoding": "identity"})
        response = connection.getresponse()
        if response.status != 200:
            return response.status, "", ""
        if response.getheader("Content-Encoding", "identity").lower() != "identity":
            raise FetchError("The server returned unsupported compressed content.")
        data = bytearray()
        while chunk := response.read1(32 * 1024):
            if len(data) + len(chunk) > BYTE_LIMIT:
                raise FetchError("The server response exceeds 512 KiB.")
            if monotonic() - start > REQUEST_TIMEOUT:
                raise FetchError("The server response exceeded the time limit.")
            data.extend(chunk)
        try:
            decoded = data.decode(response.headers.get_content_charset("utf-8"), errors="replace")
        except (LookupError, TypeError):
            decoded = data.decode("utf-8", errors="replace")
        return response.status, response.headers.get_content_type(), decoded
    finally:
        connection.close()


def retrieve_allowed_page(url, *, resolve=public_address, request=download, pause=sleep):
    parts = urlsplit(url)
    standard_port = {"http": 80, "https": 443}.get(parts.scheme)
    if (not standard_port or not parts.hostname or parts.username is not None or parts.password is not None
            or parts.port not in (None, standard_port)):
        raise FetchError("Use a public HTTP or HTTPS URL on its standard port.")
    address = resolve(parts.hostname, standard_port)
    robots_url = urlunsplit((parts.scheme, parts.netloc, "/robots.txt", "", ""))
    status, content_type, body = request(robots_url, address)
    delay = 1.0
    if status == 200:
        if content_type != "text/plain":
            raise FetchError("The site did not return a plain-text robots.txt file.")
        rules = RobotFileParser(robots_url)
        rules.parse(body.splitlines())
        if not rules.can_fetch(USER_AGENT, url):
            raise FetchError("The site's robots.txt disallows this page.")
        delay = max(delay, rules.crawl_delay(USER_AGENT) or 0)
        rate = rules.request_rate(USER_AGENT)
        if rate and rate.requests > 0:
            delay = max(delay, rate.seconds)
    elif status not in (404, 410):
        raise FetchError("Could not confirm crawl access from robots.txt.")
    if delay > 15:
        raise FetchError("The site's crawl delay exceeds this interactive fetcher's limit.")
    pause(delay)
    status, content_type, html = request(url, address)
    if status != 200 or content_type not in {"text/html", "application/xhtml+xml"}:
        raise FetchError(f"The URL did not return an HTML page (HTTP {status}). Use the final public page URL.")
    return html


def fetch_public_page(url):
    global _last_finished
    if not _fetch_lock.acquire(blocking=False):
        raise FetchError("A public-page fetch is already running. Try again after it finishes.")
    try:
        if monotonic() - _last_finished < 15:
            raise FetchError("Wait 15 seconds between fetches and respect any longer site-wide rate limits.")
        try:
            return retrieve_allowed_page(url)
        except (OSError, HTTPException) as error:
            raise FetchError("The public website could not be reached from this machine.") from error
        finally:
            _last_finished = monotonic()
    finally:
        _fetch_lock.release()
