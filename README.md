# Copado User Story → package.xml Quick Action

Generate a deploy-ready `package.xml` (and `destructiveChanges.xml`) directly from a **Copado User Story** record page — in one click.

No Apex. No extra permissions. Just open the User Story, click the button, copy or download.

---

## What it does

- Reads the **User Story Metadata** related list on the User Story.
- Builds a clean, sorted `package.xml` from items marked **Add** / **Retrieve Only**.
- Builds a matching `destructiveChanges.xml` from items marked **Remove** / **Delete**.
- Lets you **Copy** to clipboard or **Download** the file.

That's it.

---

## Project structure

```
packageGeneratorQuickAction/
├── force-app/
│   └── main/
│       └── default/
│           ├── lwc/
│           │   └── userStoryPackageXml/
│           │       ├── userStoryPackageXml.html
│           │       ├── userStoryPackageXml.js
│           │       ├── userStoryPackageXml.css
│           │       └── userStoryPackageXml.js-meta.xml
│           └── quickActions/
│               └── copado__User_Story__c.View_Package_XML.quickAction-meta.xml
├── manifest/
│   └── package.xml
├── .forceignore
├── .gitignore
├── README.md
├── package.json
└── sfdx-project.json
```

---

## Install

Clone and deploy with the Salesforce CLI:

```bash
git clone https://github.com/<your-org>/packageGeneratorQuickAction.git
cd packageGeneratorQuickAction

sf org login web -a myOrg
sf project deploy start -o myOrg -x manifest/package.xml
```

Or open the folder in VS Code with the Salesforce Extension Pack and deploy from the manifest.

---

## Add the button to the User Story page

The deploy creates the quick action, but you need to drop it on the layout:

1. **Setup → Object Manager → User Story (`copado__User_Story__c`) → Page Layouts**.
2. Open the layout used by your record type.
3. In the palette, switch to **Mobile & Lightning Actions**.
4. Drag **View Package XML** into the **Salesforce Mobile and Lightning Experience Actions** section.
5. Save.

Done. The button now shows up on every User Story.

---

## How to use it

1. Open any Copado User Story.
2. Click **View Package XML**.
3. Pick a tab:
   - **package.xml** — what to deploy or retrieve.
   - **destructiveChanges.xml** — what to delete (hidden when nothing to delete).
4. Hit **Copy** or **Download**.

When deploying, save the destructive file as `destructiveChanges.xml` next to your `package.xml`.

---

## Requirements

- Salesforce org with **Copado** installed.
- API version 60 or higher.

---

## Contributing

Issues and PRs welcome. If you use this in your org, I'd love to hear about it.

---

## License

MIT. Use it, fork it, ship it.
