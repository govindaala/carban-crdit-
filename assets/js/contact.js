import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "./appwrite-config.js";

const form = document.querySelector("#vanamora-enquiry-form");
if (form) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const button=form.querySelector('button[type="submit"]');
    const output=form.querySelector(".form-success");
    const get=(name)=>form.elements.namedItem(name)?.value?.trim()||"";
    button.disabled=true; button.textContent="Sending securely…";
    try {
      const {Client,Functions}=await import("https://cdn.jsdelivr.net/npm/appwrite@17.0.0/+esm");
      const client=new Client().setEndpoint(APPWRITE_ENDPOINT).setProject(APPWRITE_PROJECT_ID);
      const functions=new Functions(client);
      const execution=await functions.createExecution({functionId:"vanamora-admin-api",body:JSON.stringify({action:"submit-enquiry",name:get("name"),email:get("email"),category:get("category"),subject:get("subject"),message:get("message"),website:get("website")}),async:false,method:"POST"});
      const result=JSON.parse(execution.responseBody||"{}");
      if(execution.status!=="completed"||!result.ok) throw new Error(result.message||"Enquiry could not be sent.");
      output.textContent=result.message; output.style.display="block"; output.scrollIntoView({behavior:"smooth",block:"center"}); form.reset();
    } catch(error) {
      output.textContent="आपका संदेश अभी भेजा नहीं जा सका। हमारी तकनीकी टीम समस्या ठीक कर रही है। कृपया कुछ समय बाद दोबारा प्रयास करें।"; output.style.display="block"; output.style.color="#9b2c2c";
    } finally { button.disabled=false; button.textContent="Send enquiry →"; }
  });
}