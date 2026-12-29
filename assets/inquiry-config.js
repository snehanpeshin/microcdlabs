// Set endpoint to "" for email-only mode.
window.microcdInquiryConfig = Object.freeze({endpoint: location.protocol === "https:" ? location.origin + "/api/enquiries" : ""});
