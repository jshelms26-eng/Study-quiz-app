"use strict";
const form=document.getElementById("support-form");
form?.addEventListener("submit",event=>{
  event.preventDefault();
  const type=document.getElementById("support-category").value;
  const description=document.getElementById("support-message").value.trim();
  const status=document.getElementById("support-status");
  if(!description){status.textContent="Please describe the issue first.";return;}
  const subject=encodeURIComponent("Knovi support — "+type);
  const body=encodeURIComponent(description+"\n\nSent from Knovi’s support page.");
  status.textContent="Email draft requested. If your email app does not open, email studyknovi@gmail.com directly.";
  location.href="mailto:studyknovi@gmail.com?subject="+subject+"&body="+body;
});
