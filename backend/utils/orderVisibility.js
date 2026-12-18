function adminOrdersVisibilityFilter() {
  return {
    $or: [
      { stockRequest: null },
      { checkoutDetailsCompletedAt: { $ne: null } },
    ],
  };
}

module.exports = { adminOrdersVisibilityFilter };
