# VANAMORA 🌱
**Grow Trees. Empower Farmers. Restore Earth.**

A farmer-first agroforestry and climate platform concept. This repository contains the public website prototype and farmer onboarding experience.

## Website map
- `index.html` — brand homepage
- `about.html` — mission, vision and values
- `how-it-works.html` — project journey and carbon integrity
- `farmer.html` — farmer onboarding prototype
- `buyers.html` — buyer and partner information
- `faq.html` — frequently asked questions
- `contact.html` — enquiry prototype
- `privacy-policy.html`, `terms.html`, `cookie-policy.html`, `data-policy.html` — draft policies
- `assets/css/site.css`, `assets/js/site.js` — shared design system and interactions

## Current technical status
The forms are front-end demonstrations only. They do not send or persist submissions. The cookie notice stores a preference in browser local storage. No real farmer information should be entered yet.

## Planned production architecture
- Appwrite Free tier for initial backend testing, subject to current quotas and suitability
- Appwrite Auth for secure user identity
- Appwrite database / TablesDB for farmer profiles, parcels, tree groups, consent and verification records
- Private Storage bucket for farm evidence
- Server-side validation and role-based access for farmer, verifier, admin and buyer
- Buyer-facing aggregated and permissioned project information only

## Security rules
- Never commit real farmer personal data, credentials, API keys, secrets or private documents.
- Keep Appwrite secrets in server-side environment variables, never in frontend JavaScript.
- Use least privilege and private storage.
- Do not collect Aadhaar or bank details in general farmer registration.
- Do not expose exact farm coordinates or raw farmer records publicly.

## Carbon-credit integrity
Registration and tree counts do not guarantee carbon-credit eligibility or issuance. A project needs an applicable methodology, baseline, additionality, quantification, monitoring, safeguards and required independent validation / verification.

## Policies
The included policies are draft templates and must be reviewed and completed by qualified legal counsel before production launch. Replace all placeholders with the actual operating entity, address, grievance contact, retention schedule, governing law and actual processing practices.

## Run locally
Open `index.html` in a browser. For hosting, deploy as a static site. Connect forms to Appwrite only after authentication, permissions, privacy notice and server-side validation are implemented.
