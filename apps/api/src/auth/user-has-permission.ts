import type { PrismaService } from '../prisma/prisma.service';
import { grantedBy, type Permission } from './permissions';

/** Lee la base en cada llamada: cuenta activa, rol vigente y activo, y permiso concedido. */
export async function userHasPermission(
  prisma: PrismaService,
  userId: string,
  permission: Permission,
): Promise<boolean> {
  const granted = await prisma.userRole.findFirst({
    where: {
      userId,
      revokedAt: null,
      user: { status: 'ACTIVE' },
      role: { isActive: true, permissions: { some: { permission: { in: grantedBy(permission) } } } },
    },
    select: { id: true },
  });
  return granted !== null;
}
