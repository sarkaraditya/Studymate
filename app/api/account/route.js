import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { currentUserId, unauthorized, notFound, bad, readJson } from '@/lib/api';

export const dynamic = 'force-dynamic';

// GET /api/account -> current user's account details
export async function GET() {
  const userId = await currentUserId();
  if (!userId) return unauthorized();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      password: true,
      createdAt: true,
      accounts: { select: { provider: true } },
    },
  });
  if (!user) return notFound();

  const providers = [];
  if (user.password) providers.push('Email & Password');
  for (const acc of user.accounts) {
    const label = acc.provider.charAt(0).toUpperCase() + acc.provider.slice(1);
    if (!providers.includes(label)) providers.push(label);
  }

  return NextResponse.json({
    account: {
      id: user.id,
      name: user.name || '',
      email: user.email || '',
      image: user.image || null,
      createdAt: user.createdAt,
      providers,
    },
  });
}

// PATCH /api/account -> update display name
export async function PATCH(req) {
  const userId = await currentUserId();
  if (!userId) return unauthorized();

  const body = await readJson(req);
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name) return bad('Name is required.');
  if (name.length > 80) return bad('Name must be 80 characters or fewer.');

  const updated = await prisma.user.update({
    where: { id: userId },
    data: { name },
    select: { id: true, name: true, email: true, image: true, createdAt: true },
  });

  return NextResponse.json({ account: updated });
}
