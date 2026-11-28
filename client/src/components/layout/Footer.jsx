import { Building2, Mail, MessageCircle, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePublicSettings } from '../../queries/useMasterData.js';

export function Footer() {
  const { data: settings } = usePublicSettings();
  const contact = settings?.contact || {};
  const social = settings?.social || {};

  const whatsappUrl = contact.whatsapp
    ? `https://wa.me/${String(contact.whatsapp).replace(/\D/g, '')}`
    : null;

  return (
    <footer className="bg-slate-900 text-slate-300 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-3 gap-8">
        <div>
          <div className="flex items-center gap-2 text-white font-bold text-lg mb-3">
            <Building2 className="w-5 h-5 text-brand-500" />
            <span>{settings?.appName || 'Ranchi Rental Service'}</span>
          </div>
          <p className="text-sm text-slate-400 leading-relaxed">
            {settings?.about ||
              'Verified rooms, flats, hostels, and PGs across Ranchi with transparent daily pricing and hassle-free scheduled visits.'}
          </p>
        </div>

        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-white mb-3">
            Contact Information
          </h3>
          <ul className="space-y-2.5 text-sm">
            {whatsappUrl && (
              <li>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 hover:text-white transition-colors"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-400" />
                  <span>WhatsApp: {contact.whatsapp}</span>
                </a>
              </li>
            )}
            {contact.phone && (
              <li>
                <a
                  href={`tel:${contact.phone}`}
                  className="inline-flex items-center gap-2 hover:text-white transition-colors"
                >
                  <Phone className="w-4 h-4 text-brand-400" />
                  <span>{contact.phone}</span>
                </a>
              </li>
            )}
            {contact.email && (
              <li>
                <a
                  href={`mailto:${contact.email}`}
                  className="inline-flex items-center gap-2 hover:text-white transition-colors"
                >
                  <Mail className="w-4 h-4 text-amber-400" />
                  <span>{contact.email}</span>
                </a>
              </li>
            )}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-white mb-3">
            Explore &amp; Social
          </h3>
          <div className="flex flex-wrap gap-3 text-sm mb-4">
            <Link to="/properties" className="hover:text-white">
              Browse Properties
            </Link>
            <Link to="/auth" className="hover:text-white">
              Login / Register
            </Link>
          </div>
          <div className="flex flex-wrap gap-3 text-xs">
            {social.instagram && (
              <a
                href={social.instagram}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                Instagram
              </a>
            )}
            {social.facebook && (
              <a
                href={social.facebook}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                Facebook
              </a>
            )}
            {social.youtube && (
              <a
                href={social.youtube}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                YouTube
              </a>
            )}
            {(social.others || []).map((item, idx) => (
              <a
                key={`${item.label}-${idx}`}
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                {item.label}
              </a>
            ))}
          </div>
        </div>
      </div>
      <div className="border-t border-slate-800 py-4 px-4 text-center text-xs text-slate-500">
        &copy; {new Date().getFullYear()} {settings?.appName || 'Ranchi Rental Service'}. All rights reserved.
      </div>
    </footer>
  );
}
