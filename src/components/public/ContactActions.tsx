import { AtSign, Mail, Phone, type LucideIcon } from 'lucide-react';
import type { Model } from '@bookingapp/shared-types';
import { contactChannels } from '@/lib/contact';
import { compactPrimaryButton, compactSecondaryButton } from '@/components/ui/styles';

interface ContactActionsProps {
  tenant: Model.Tenant;
  /**
   * `primary` — kontakt jest głównym działaniem ekranu: pierwszy kanał dostaje
   * wypełniony przycisk. `secondary` — wszystkie przyciski z obrysem.
   */
  emphasis?: 'primary' | 'secondary';
}

interface Channel {
  key: string;
  label: string;
  value: string;
  action: string;
  /** Pełna nazwa dla czytnika ekranu; zaczyna się od widocznej etykiety. */
  actionLabel: string;
  href: string;
  external: boolean;
  icon: LucideIcon;
}

/**
 * Kanały kontaktu podane przez salon. Numer i nazwa konta stoją tekstem obok
 * krótkiego przycisku — etykieta przycisku nigdy nie łamie się na dwie linie.
 */
export function ContactActions({ tenant, emphasis = 'secondary' }: ContactActionsProps) {
  const { phone, phoneHref, email, instagram } = contactChannels(tenant.contact);

  const channels: Channel[] = [];
  if (phone && phoneHref) {
    channels.push({
      key: 'phone',
      label: 'Telefon',
      value: phone,
      action: 'Zadzwoń',
      actionLabel: `Zadzwoń: ${phone}`,
      href: phoneHref,
      external: false,
      icon: Phone,
    });
  }
  if (instagram) {
    channels.push({
      key: 'instagram',
      label: 'Instagram',
      value: `@${instagram}`,
      action: 'Napisz',
      actionLabel: `Napisz na Instagramie: @${instagram}`,
      href: `https://www.instagram.com/${encodeURIComponent(instagram)}/`,
      external: true,
      icon: AtSign,
    });
  }
  if (email) {
    channels.push({
      key: 'email',
      label: 'E-mail',
      value: email,
      action: 'Napisz',
      actionLabel: `Napisz e-mail: ${email}`,
      href: `mailto:${email}`,
      external: false,
      icon: Mail,
    });
  }

  if (channels.length === 0) return null;

  return (
    <ul className="space-y-3">
      {channels.map((channel, index) => {
        const Icon = channel.icon;
        const filled = emphasis === 'primary' && index === 0;
        return (
          <li key={channel.key} className="flex items-center justify-between gap-3">
            <span className="min-w-0">
              <span className="block type-support text-muted">{channel.label}</span>
              <span className="block type-body type-numeric break-words text-ink">
                {channel.value}
              </span>
            </span>
            <a
              href={channel.href}
              aria-label={channel.actionLabel}
              {...(channel.external
                ? { target: '_blank', rel: 'noopener noreferrer' }
                : {})}
              className={filled ? compactPrimaryButton : compactSecondaryButton}
            >
              <Icon className="size-4" aria-hidden="true" />
              {channel.action}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
