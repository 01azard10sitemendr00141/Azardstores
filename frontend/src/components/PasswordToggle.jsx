import { Eye, EyeOff } from "lucide-react";

export default function PasswordToggle({ shown, onToggle }) {
  return (
    <button type="button" onClick={onToggle} aria-label={shown ? "Hide password" : "Show password"} className="shrink-0 -mr-1 w-9 h-9 flex items-center justify-center text-cream/60 hover:text-cream transition">
      {shown ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
    </button>
  );
}
