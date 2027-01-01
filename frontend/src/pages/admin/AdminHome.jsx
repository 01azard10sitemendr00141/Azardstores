import { Navigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import AdminOverview from "./AdminOverview";

// The Overview shows sales figures, so only staff who may see analytics get it.
// Everyone else lands on the first area they can use.
export default function AdminHome() {
  const { user } = useAuth();
  const permissions = user?.permissions || [];
  if (permissions.includes("analytics")) return <AdminOverview />;
  if (permissions.includes("orders")) return <Navigate to="/admin/orders?tab=requests" replace />;
  if (permissions.includes("stock")) return <Navigate to="/admin/products?inventory=needs_restock" replace />;
  return <p className="text-sm text-cream/60">Your account has no admin areas yet. Ask the Owner to set your level.</p>;
}
