const mongoose = require("mongoose");

// What shoppers search for, counted only when the search found something.
// Powers the "Popular searches" suggestions.
const searchTermSchema = new mongoose.Schema(
  {
    term: { type: String, required: true, unique: true, maxlength: 40 },
    count: { type: Number, default: 0 },
    lastSearchedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);

module.exports = mongoose.model("SearchTerm", searchTermSchema);
