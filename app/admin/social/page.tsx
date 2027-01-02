import { getAdmin } from '@/app/admin-auth';
import { notFound } from 'next/navigation';
import { adminSocial } from '@/db/social';
import SocialAdmin from './SocialAdmin';
export const dynamic='force-dynamic';
export default async function SocialAdminPage(){if(!await getAdmin())notFound();return <SocialAdmin initial={await adminSocial()}/>;}
