from dataclasses import dataclass
from html.parser import HTMLParser
import json
import re
from urllib.parse import unquote


EMAIL = re.compile(r"[a-z0-9][a-z0-9._%+\-]{0,63}@[a-z0-9-]+(?:\.[a-z0-9-]+)+", re.I)
ROLES = {role.lower(): role for role in (
    "Principal", "Headteacher", "Head of School", "Admissions Officer", "Admissions Manager", "School Administrator",
)}
ROLE_LINE = re.compile(r"(" + "|".join(ROLES) + r")\s*[:–—-]\s*(.{3,120})", re.I)
MAILBOXES = {
    "admission": "Admissions", "admissions": "Admissions", "enrollment": "Admissions", "enrolment": "Admissions",
    "admin": "Administration", "administration": "Administration", "office": "School office",
    "reception": "School office", "principal": "Principal's office", "headteacher": "Principal's office",
    "info": "General enquiry", "enquiries": "General enquiry", "inquiries": "General enquiry", "contact": "General enquiry",
}
SCHOOL_TYPES = {"school", "elementaryschool", "middleschool", "highschool", "educationalorganization"}
BLOCKS = {"p", "div", "li", "h1", "h2", "h3", "h4", "br", "section", "article", "td", "tr"}
SKIP = {"script", "style", "textarea", "template", "noscript"}


@dataclass(frozen=True)
class Finding:
    kind: str
    value: str
    category: str
    evidence: str


class SchoolPage(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.structured = []
        self.blocks = []
        self.text = []
        self.skipped = []
        self.json_parts = None

    def finish_block(self):
        if self.text:
            self.blocks.append(" ".join("".join(self.text).split()))
            self.text.clear()

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if self.skipped:
            if tag == self.skipped[-1]:
                self.skipped.append(tag)
            return
        if tag in SKIP or (tag in BLOCKS and tag != "br" and "hidden" in fields):
            self.finish_block()
            self.skipped.append(tag)
            if tag == "script" and (fields.get("type") or "").lower() == "application/ld+json":
                self.json_parts = []
        elif tag == "a" and fields.get("href") and "hidden" not in fields:
            self.links.append(fields["href"])
        elif tag in BLOCKS:
            self.finish_block()

    def handle_endtag(self, tag):
        if self.skipped:
            if tag != self.skipped[-1]:
                return
            self.skipped.pop()
            if tag == "script" and self.json_parts is not None:
                try:
                    self.structured.append(json.loads("".join(self.json_parts)))
                except (ValueError, RecursionError):
                    pass
                self.json_parts = None
        elif tag in BLOCKS:
            self.finish_block()

    def handle_data(self, value):
        if self.json_parts is not None:
            self.json_parts.append(value)
        elif not self.skipped:
            self.text.append(value)


def reasonable_name(value):
    return (isinstance(value, str) and len(value) <= 120 and 2 <= len(value.split()) <= 8
            and all(c.isalpha() or c in " .,'’-‐" for c in value))


def extract_contacts(html):
    page = SchoolPage()
    page.feed(html)
    page.close()
    page.finish_block()
    findings = {}

    def add(kind, value, category, evidence):
        if len(findings) < 200:
            key = re.sub(r"\D", "", value) if kind == "phone" else value.casefold()
            findings.setdefault((kind, key, category), Finding(kind, value, category, evidence))

    def email(value, evidence):
        if not isinstance(value, str):
            return
        value = value.strip()
        category = MAILBOXES.get(value.partition("@")[0].lower())
        if category and len(value) <= 254 and EMAIL.fullmatch(value) and ".." not in value:
            add("email", value.lower(), category, evidence)

    def phone(value, evidence):
        if not isinstance(value, str):
            return
        value = value.strip()
        if re.fullmatch(r"\+?[\d(). \-]{7,35}", value) and 7 <= len(re.sub(r"\D", "", value)) <= 15:
            add("phone", value, "Institutional phone candidate", evidence)

    for href in page.links:
        scheme, _, raw = href.partition(":")
        value = unquote(raw.split("?", 1)[0])
        if scheme.lower() == "mailto":
            email(value, "mailto link")
        elif scheme.lower() == "tel":
            phone(value, "tel link")
    for block in page.blocks:
        for match in EMAIL.finditer(block):
            email(match.group(), "Page text")
        match = ROLE_LINE.fullmatch(block)
        if match and reasonable_name(match[2]):
            add("name", match[2], ROLES[match[1].lower()], "Role label in page text")
    nodes = list(reversed(page.structured))
    while nodes:
        node = nodes.pop()
        if isinstance(node, list):
            nodes.extend(reversed(node))
        if not isinstance(node, dict):
            continue
        label = node.get("@type")
        labels = label if isinstance(label, list) else [label]
        if any(isinstance(t, str) and t.rsplit("/", 1)[-1].lower() in SCHOOL_TYPES for t in labels):
            email(node.get("email"), "School JSON-LD")
            phone(node.get("telephone"), "School JSON-LD")
            employees = node.get("employee")
            for person in employees if isinstance(employees, list) else [employees]:
                if isinstance(person, dict):
                    title, name = person.get("jobTitle"), person.get("name")
                    if isinstance(title, str) and title.strip().lower() in ROLES and reasonable_name(name):
                        add("name", name, ROLES[title.strip().lower()], "School employee JSON-LD")
        if "@graph" in node:
            nodes.append(node["@graph"])
    return list(findings.values())
