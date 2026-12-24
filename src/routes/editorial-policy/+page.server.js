import { redirect } from '@sveltejs/kit';
import { resolveEditorialRedirect } from '$lib/server/editorial-redirect.js';

/** @type {import('./$types').PageServerLoad} */
export const load = ({ url }) => {
  redirect(308, resolveEditorialRedirect(url));
};
