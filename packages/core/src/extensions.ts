import type { GlobalRole } from '@analystiq/shared';

export interface ExtensionNavItem {
  id: string;
  label: string;
  href: string;
  icon: string;
  requiredRoles?: GlobalRole[];
  section: 'enterprise' | 'workspace';
}

export interface AnalystIqExtension {
  readonly id: string;
  readonly name: string;
  readonly edition: 'community' | 'enterprise';
  getNavItems?(): ExtensionNavItem[];
}

export class ExtensionRegistry {
  private readonly extensions = new Map<string, AnalystIqExtension>();

  register(extension: AnalystIqExtension): void {
    if (this.extensions.has(extension.id)) {
      throw new Error(`Extension "${extension.id}" is already registered.`);
    }
    this.extensions.set(extension.id, extension);
  }

  list(): AnalystIqExtension[] {
    return Array.from(this.extensions.values());
  }

  getNavItems(userRole: GlobalRole): ExtensionNavItem[] {
    return this.list()
      .flatMap((ext) => ext.getNavItems?.() ?? [])
      .filter((item) => !item.requiredRoles || item.requiredRoles.includes(userRole));
  }
}
