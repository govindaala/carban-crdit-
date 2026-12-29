# VANAMORA 🌱
**Grow Trees. Empower Farmers. Restore Earth.**

Vanamora is a farmer-first climate and agroforestry platform concept. This repository contains the responsive farmer onboarding website.

## Current status
- Responsive landing page and farmer registration form
- Farmer contact and location fields
- Land parcel information
- Repeatable tree-species groups (species, count, location, age, height, girth and health)
- Crop and farming-practice fields
- Consent declarations
- English / Hindi language toggle (initial prototype)
- No server submission or persistent storage yet

## Important privacy note
This is a front-end prototype. Do not collect Aadhaar numbers, bank account numbers, IFSC details or identity-document images until secure authentication, access control, encryption, retention/deletion policy and explicit informed consent are implemented. Never expose personal farmer records in a public repository.

## Planned architecture
- Frontend: static responsive web app
- Backend: Appwrite Free tier (subject to current quotas and availability)
- Authentication: phone/email verification
- Database: farmer profiles, land parcels, tree inventories, crop records, consent and verification status
- Storage: private bucket for farm photos and documents
- Roles: farmer, field verifier, administrator and carbon-credit buyer
- Buyer access: only aggregated / permissioned project data, not unrestricted personal data

## Carbon-credit integrity
Tree counts alone do not create issued carbon credits. Eligibility, baseline, additionality, permanence, leakage, monitoring, reporting, verification and the selected methodology must be assessed under the applicable carbon programme.

## Run locally
Open `index.html` in a browser. This prototype does not transmit or save submitted information.

## Deployment
Can be deployed as a static site after the production backend, privacy notice and operational details are ready.
