import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

function formatLeft(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

// Unpaid orders: a plain "Cancel order" button.
// Paid orders: "Request cancellation" with a countdown for the 1-hour window
// after payment; once it closes the button is replaced by a note.
export default function CancelOrderButton({ order, onCancel }) {
  const closesAt = order.cancelWindow?.closesAt ? new Date(order.cancelWindow.closesAt).getTime() : null;
  const isPaid = order.paymentStatus === "paid";
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isPaid || !closesAt || closesAt <= Date.now()) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isPaid, closesAt]);

  if (!isPaid) {
    return (
      <button onClick={() => onCancel(order)} className="inline-flex min-h-11 items-center rounded-lg px-3 text-xs text-red-300 hover:text-red-200 sm:min-h-0">
        Cancel order
      </button>
    );
  }

  const msLeft = closesAt ? closesAt - now : 0;
  if (!order.cancelWindow?.open || msLeft <= 0) {
    return <p className="px-3 text-xs text-cream/45">Cancellation window closed. Contact Azard Stores if you need help.</p>;
  }
  return (
    <button onClick={() => onCancel(order)} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-xs text-red-300 hover:text-red-200 sm:min-h-0">
      Request cancellation
      <span className="inline-flex items-center gap-1 text-cream/55"><Clock size={11} /> {formatLeft(msLeft)} left</span>
    </button>
  );
}
