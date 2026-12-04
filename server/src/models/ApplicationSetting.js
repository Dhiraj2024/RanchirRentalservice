import mongoose from 'mongoose';

const socialLinkSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true }
  },
  { _id: false }
);

const applicationSettingSchema = new mongoose.Schema(
  {
    singletonKey: {
      type: String,
      default: 'DEFAULT',
      unique: true
    },
    about: {
      type: String,
      trim: true,
      default:
        'Ranchi Rental Service helps students, working professionals, and families find verified rooms, flats, hostels, and PGs across Ranchi with transparent daily pricing and hassle-free visits.'
    },
    contact: {
      phone: { type: String, trim: true, default: '' },
      email: { type: String, trim: true, default: '' },
      whatsapp: { type: String, trim: true, default: '' }
    },
    social: {
      instagram: { type: String, trim: true, default: '' },
      facebook: { type: String, trim: true, default: '' },
      youtube: { type: String, trim: true, default: '' },
      others: { type: [socialLinkSchema], default: [] }
    },
    repeatVisitPolicy: {
      enabled: { type: Boolean, default: true },
      windowDays: { type: Number, default: 7, min: 1 },
      action: {
        type: String,
        enum: ['ALLOW_WITH_EXTRA_FEE', 'ALLOW_FREE', 'BLOCK'],
        default: 'ALLOW_WITH_EXTRA_FEE'
      },
      extraCharge: { type: Number, default: 50, min: 0 },
      description: {
        type: String,
        default:
          'Repeat visits to the same property within 7 days may incur a repeat-visit fee as configured by the admin.'
      }
    },
    cancellationPolicy: {
      type: String,
      trim: true,
      default:
        'Cancellation requests are reviewed by the Ranchi Rental Service admin team. Approved refunds are processed manually after verification.'
    },
    visitHoldMinutes: {
      type: Number,
      default: 15,
      min: 5,
      max: 60
    },
    pendingBookingExpiryMinutes: {
      type: Number,
      default: 30,
      min: 10,
      max: 1440
    },
    visitCartPricing: {
      extraPropertyMode: {
        type: String,
        enum: ['PER_EXTRA_PROPERTY', 'BLOCK_WITH_MESSAGE'],
        default: 'PER_EXTRA_PROPERTY'
      },
      extraPropertyPrice: { type: Number, default: 100, min: 0 },
      maxPropertiesPerVisit: { type: Number, default: 10, min: 1 },
      overThreeMessage: {
        type: String,
        trim: true,
        default: 'Additional properties beyond 3 are charged at ₹100 per extra property.'
      }
    }
  },
  { timestamps: true }
);

export const ApplicationSetting = mongoose.model('ApplicationSetting', applicationSettingSchema);
