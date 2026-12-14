// Accounts created with a phone number have no email until the customer adds
// one, so email can no longer be a plain unique index (which allows only one
// missing value). This swaps it for a unique index that only covers real
// emails. Safe to run on every start.
const NEW_INDEX = "email_unique_nonempty";

async function ensureUserIndexes(User) {
  const collection = User.collection;
  let indexes = [];
  try {
    indexes = await collection.indexes();
  } catch (err) {
    if (err.codeName !== "NamespaceNotFound") throw err;
  }
  const old = indexes.find((index) => index.name === "email_1" && !index.partialFilterExpression);
  if (old) await collection.dropIndex("email_1");
  await collection.createIndex(
    { email: 1 },
    { name: NEW_INDEX, unique: true, partialFilterExpression: { email: { $type: "string", $gt: "" } } }
  );
}

module.exports = { ensureUserIndexes, NEW_INDEX };
