// prisma/seed.ts
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

// Seed runs as the table owner (DIRECT_URL), which bypasses RLS by design.
const prisma = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });

async function main(): Promise<void> {
  const passwordHash = await argon2.hash('Passw0rd!demo', { type: argon2.argon2id });
  const user = await prisma.user.upsert({
    where: { email: 'demo@clientflow.dev' },
    update: {},
    create: { email: 'demo@clientflow.dev', name: 'Demo Owner', passwordHash, emailVerifiedAt: new Date() },
  });

  const workspace = await prisma.workspace.upsert({
    where: { slug: 'demo-studio' },
    update: {},
    create: { name: 'Demo Studio', slug: 'demo-studio', plan: 'TEAM', invoiceCounter: 1 },
  });

  await prisma.membership.upsert({
    where: { userId_workspaceId: { userId: user.id, workspaceId: workspace.id } },
    update: {},
    create: { userId: user.id, workspaceId: workspace.id, role: 'OWNER' },
  });

  const existing = await prisma.client.findFirst({ where: { workspaceId: workspace.id } });
  if (existing) return;

  const client = await prisma.client.create({
    data: { workspaceId: workspace.id, name: 'Acme Corp', billingEmail: 'billing@acme.test', currency: 'USD' },
  });
  const project = await prisma.project.create({
    data: { workspaceId: workspace.id, clientId: client.id, name: 'Website redesign', budgetCents: 800000 },
  });
  await prisma.task.createMany({
    data: [
      { workspaceId: workspace.id, projectId: project.id, title: 'Discovery workshop', status: 'DONE' },
      { workspaceId: workspace.id, projectId: project.id, title: 'Wireframes', status: 'IN_PROGRESS', priority: 'HIGH' },
      { workspaceId: workspace.id, projectId: project.id, title: 'Visual design', status: 'TODO' },
    ],
  });
  await prisma.invoice.create({
    data: {
      workspaceId: workspace.id,
      clientId: client.id,
      number: 'INV-0001',
      status: 'DRAFT',
      dueDate: new Date(Date.now() + 14 * 86_400_000),
      subtotalCents: 250000,
      taxCents: 0,
      totalCents: 250000,
      items: { create: [{ workspaceId: workspace.id, description: 'Discovery & strategy', quantity: 1, unitPriceCents: 250000 }] },
    },
  });
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error: unknown) => {
    process.stderr.write(`Seed failed: ${String(error)}\n`);
    await prisma.$disconnect();
    process.exit(1);
  });
