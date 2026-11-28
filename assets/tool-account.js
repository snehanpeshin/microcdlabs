// Credentials stay with the LabOps identity provider. Tool records stay on this device.
export async function mountToolAccount(tool) {
  const container = document.querySelector("[data-tool-account]");
  if (!container || !["microcdlabs.com","www.microcdlabs.com"].includes(location.hostname)) return null;
  const base = "https://labops.microcdlabs.com";
  const endpoint = base+"/api/tools/session";
  async function identity() {
    const result = await fetch(endpoint,{credentials:"include",cache:"no-store",signal:AbortSignal.timeout(5000)});
    if (!result.ok) throw new Error("Account service unavailable.");
    return (await result.json()).user;
  }
  let user;
  try {user = await identity();} catch {container.textContent = "Offline · guest";return null;}
  const next = "/auth/tool-return?tool="+tool;
  if (user) {
    const label = document.createElement("span");
    label.textContent = user.email || "Signed in";
    const logout = document.createElement("button");
    logout.className = "command"; logout.type = "button"; logout.textContent = "Sign out";
    logout.addEventListener("click",async()=>{
      if (tool !== "modeler" && !confirm("Sign out and close this analysis? Export any unsaved results first.")) return;
      logout.disabled = true;
      try {
        const result = await fetch(endpoint,{method:"POST",credentials:"include",cache:"no-store"});
        if (!result.ok) throw new Error();
        location.reload();
      } catch {logout.disabled = false;label.textContent = "Sign-out failed. Try again.";}
    });
    container.replaceChildren(label,logout);
  } else {
    const login = document.createElement("a");
    login.href = base+"/login?"+new URLSearchParams({next});
    login.className = "command"; login.textContent = "Sign in";
    if (tool !== "modeler") login.addEventListener("click",event=>{
      if (!confirm("Continue to sign-in? Export any unsaved analysis first.")) event.preventDefault();
    });
    container.replaceChildren(login);
  }
  // Recheck when returning from another tab or the browser's back/forward cache.
  async function checkChange() {
    if (document.hidden) return;
    try {if ((await identity())?.id !== user?.id) location.reload();} catch {}
  }
  document.addEventListener("visibilitychange",checkChange);
  window.addEventListener("pageshow",event=>{if(event.persisted) checkChange();});
  return user?.id || null;
}
