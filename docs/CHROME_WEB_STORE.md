# Chrome Web Store package

The 0.2.0 ZIP packages the Manifest V3 local dashboard companion. Extract it to a test directory and use Chrome's unpacked extension workflow. The extension ID appears in the popup. Start the local app and generate a code under Chrome extension. Pair the popup, then open a permitted public company page and select Capture current page, followed by Save prospect.

| Permission | User-facing use |
| --- | --- |
| activeTab and scripting | Read the active page's metadata and first visible email link on an explicit capture |
| storage | Retain the pairing token and pending captures locally |
| alarms | Retry deliveries to the paired loopback backend |
| sidePanel | Display the capture and prospect interface in a Chrome side panel |
| http://127.0.0.1/* | Connect to the local dashboard service at 127.0.0.1:8765 |

Suggested listing name is PROSPECTX AI. Suggested summary is “Capture public company information and save it to your local PROSPECTX workspace.” The single purpose is to capture and organize public company prospect information in a local workspace.

Reviewers need the local dashboard running to test pairing and sync. Include the README and exact installation steps in the reviewer instructions. Publish the privacy notice and fill in the developer dashboard disclosures using the package's actual data behavior. Add screenshots captured from the installed extension. Verify a browser-tested capture, a side panel interaction, and offline resync before submitting.

[Chrome Web Store publishing](https://developer.chrome.com/docs/webstore/publish) · [User data policies](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)
