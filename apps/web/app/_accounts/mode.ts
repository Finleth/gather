// The hosted demo and standalone preview never fall back to the account API.
export const serverAccounts = process.env.NEXT_PUBLIC_ACCOUNT_MODE === 'server';
