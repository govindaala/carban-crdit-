import { Client, Functions } from "https://sdk.appwrite.io/web/30.1.0/index.js";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "./appwrite-config.js";

const FUNCTION_ID = "vanamora-admin-api";
const form = document.querySelector("#companyRequest");

if (form) {
  const client = new Client().setEndpoint(APPWRITE_ENDPOINT).setProject(APPWRITE_PROJECT_ID);
  const functions = new Functions(client);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const button = form.querySelector('button[type="submit"]');
    const output = document.querySelector("#requestStatus");
    const value = (name) => String(form.elements.namedItem(name)?.value || "").trim();

    button.disabled = true;
    button.textContent = "Submitting…";
    output.className = "request-result";
    output.style.display = "block";
    output.textContent = "Sending your requirement securely…";

    try {
      const body = {
        companyName: value("companyName"),
        contactName: value("contactName"),
        email: value("email"),
        phone: value("phone"),
        state: value("state"),
        district: value("district"),
        farmerTarget: Number(value("farmerTarget")),
        treeTarget: Number(value("treeTarget")),
        speciesPreference: value("speciesPreference"),
        programmeNotes: value("programmeNotes")
      };
      const execution = await functions.createExecution({
        functionId: FUNCTION_ID,
        path: "/?action=submit-company-request",
        method: "POST",
        body: JSON.stringify(body),
        async: false
      });
      const payload = JSON.parse(execution.responseBody || "{}");
      if (execution.status !== "completed" || !payload.ok) {
        throw new Error(payload.message || "The requirement could not be submitted.");
      }
      form.reset();
      output.textContent = "Your company requirement has been received. VANAMORA will review the available approved farmer records and contact you. This is not yet a confirmed farmer allocation.";
    } catch (exception) {
      console.error("VANAMORA company request failed:", exception);
      output.className = "request-result error";
      output.textContent = exception.message || "The request could not be saved. Please try again or contact VANAMORA.";
    } finally {
      button.disabled = false;
      button.textContent = "Send company requirement →";
    }
  });
}
