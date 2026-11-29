const principals=new Set(['a585991d-da4e-45c9-8353-5b8af54dccf3','c49c4a33-4b1f-4f34-aee5-70acf30141aa']);
// Membership is identity based, never inherited from administrator or library permissions.
export const canUseFinance=actor=>Boolean(actor&&principals.has(actor.id)&&['admin','staff'].includes(actor.role)&&!actor.financePreview);

