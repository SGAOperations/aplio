import type { Metadata } from 'next';

import { getUsersForAdmin } from '@/prisma/data/users';

import { requireAdminOr404 } from '@/lib/auth/guards';

import { UsersTable } from '@/components/features/users-table';
import { PageHeader } from '@/components/layouts/page-header';

export const metadata: Metadata = { title: 'Users' };

export default async function UsersPage() {
  await requireAdminOr404();

  const users = await getUsersForAdmin();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Users"
        description="Platform accounts. Admin access follows SGA executive positions in SGAuth."
      />

      <UsersTable users={users} />
    </div>
  );
}
