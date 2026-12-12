// Shared labeled field for Log in, Sign up and the password pages.
export default function AuthInput({ label, id, name, type = "text", value, onChange, placeholder, suffix, prefix, minLength, maxLength, autoComplete = "off", inputMode, hint }) {
  const inputId = id || `auth-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
  return (
    <div className="mb-4">
      <label htmlFor={inputId} className="block text-sm text-cream/70 mb-1.5">{label}</label>
      <div className="flex items-center gap-2 h-12 rounded-xl border border-cream/15 bg-mall-800 px-4 transition focus-within:border-mall-accent">
        {prefix}
        <input
          id={inputId}
          name={name || inputId}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          minLength={minLength}
          maxLength={maxLength}
          style={{ outline: "none", boxShadow: "none" }}
          className="flex-1 min-w-0 bg-transparent text-[15px] text-cream placeholder-cream/35 appearance-none border-0"
          autoComplete={autoComplete}
          inputMode={inputMode}
        />
        {suffix}
      </div>
      {hint}
    </div>
  );
}
