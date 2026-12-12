import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const SCRIPT_SRC = "https://accounts.google.com/gsi/client";

function loadGoogleScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${SCRIPT_SRC}"]`);
    const script = existing || Object.assign(document.createElement("script"), { src: SCRIPT_SRC, async: true, defer: true });
    script.addEventListener("load", resolve, { once: true });
    script.addEventListener("error", reject, { once: true });
    if (!existing) document.head.appendChild(script);
  });
}

// "Continue with Google". Renders nothing until a Google client id is set
// (VITE_GOOGLE_CLIENT_ID), so the login pages look right either way.
export default function GoogleButton({ onSignedIn }) {
  const { loginWithGoogle } = useAuth();
  const holder = useRef(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!CLIENT_ID) return undefined;
    let cancelled = false;
    loadGoogleScript().then(() => {
      if (cancelled || !holder.current) return;
      window.google.accounts.id.initialize({
        client_id: CLIENT_ID,
        callback: async ({ credential }) => {
          setError("");
          try {
            onSignedIn(await loginWithGoogle(credential));
          } catch (err) {
            setError(err.response?.data?.message || "Google sign-in failed. Please try again.");
          }
        },
      });
      window.google.accounts.id.renderButton(holder.current, { type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "pill", width: Math.min(holder.current.offsetWidth || 320, 400) });
    }).catch(() => setError("Google sign-in couldn't load. Use your phone or email."));
    return () => { cancelled = true; };
  }, [loginWithGoogle, onSignedIn]);

  if (!CLIENT_ID) return null;
  return (
    <div className="mb-5">
      <div ref={holder} className="flex min-h-11 w-full justify-center" />
      {error && <p role="alert" className="mt-2 text-center text-xs text-red-400">{error}</p>}
      <div className="my-5 flex items-center gap-3 text-xs text-cream/35"><span className="h-px flex-1 bg-cream/10" />or<span className="h-px flex-1 bg-cream/10" /></div>
    </div>
  );
}
