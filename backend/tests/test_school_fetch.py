import pytest

from backend.app.schools.fetch import FetchError, public_address, retrieve_allowed_page


PAGE = "https://school.example/contact"


def test_fetch_checks_robots_and_pins_public_address_for_both_requests():
    calls = []
    pauses = []

    def request(url, address):
        calls.append((url, address))
        if url.endswith("/robots.txt"):
            return 200, "text/plain", "User-agent: *\nDisallow: /staff\nCrawl-delay: 3"
        return 200, "text/html", "<h1>Contact</h1>"

    assert retrieve_allowed_page(PAGE, resolve=lambda host, port: "93.184.216.34",
                                 request=request, pause=pauses.append) == "<h1>Contact</h1>"
    assert calls == [("https://school.example/robots.txt", "93.184.216.34"), (PAGE, "93.184.216.34")]
    assert pauses == [3]


@pytest.mark.parametrize("status,rule", [(403, ""), (500, ""), (200, "User-agent: *\nDisallow: /contact")])
def test_denied_robots_never_fetches_target(status, rule):
    def request(url, address):
        assert url.endswith("/robots.txt")
        return status, "text/plain", rule

    with pytest.raises(FetchError):
        retrieve_allowed_page(PAGE, resolve=lambda *args: "93.184.216.34", request=request,
                              pause=lambda _: pytest.fail("No second request should be scheduled."))


def test_loopback_and_nonstandard_port_are_rejected_before_fetch():
    with pytest.raises(FetchError, match="public internet"):
        public_address("127.0.0.1", 443)
    with pytest.raises(FetchError, match="standard port"):
        retrieve_allowed_page("https://school.example:8443/contact",
                              resolve=lambda *args: pytest.fail("Unexpected DNS resolution."))
