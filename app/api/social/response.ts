import { NextResponse } from 'next/server';
import { SocialError } from '@/db/social';
export const socialJson=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export function socialFailure(error:unknown){return error instanceof SocialError?socialJson({error:error.message},error.code):socialJson({error:'処理できませんでした。時間をおいてお試しください。'},500);}
