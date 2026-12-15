import {NextResponse} from 'next/server';import {getCustomerSession} from '../../../../../lib/auth';import {listCustomerStreamSubmissions} from '../../../../../lib/store';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(){const customer=await getCustomerSession();if(!customer)return NextResponse.json({error:'Войди в личный кабинет.'},{status:401});return NextResponse.json({submissions:await listCustomerStreamSubmissions(customer.id)},{headers:{'Cache-Control':'no-store'}});}
