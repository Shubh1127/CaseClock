/**
 * Fictional demo cases. All dates are relative to "today", so a judge who
 * installs the app weeks later still sees the same mix of red/amber/green.
 * No real people or client data.
 */
import { addDays, addMonths } from './rules.js';

const all = (ids) => Object.fromEntries(ids.map((id) => [id, 'verified']));

export function demoCases(today) {
  const d = (n) => addDays(today, n);
  const yearsAgo = (y, extraDays = 0) => addDays(addMonths(today, -12 * y), -extraDays);

  return [
    {
      expectedRisk: 'amber',
      summary: 'Ahmed Khan: Skilled Worker (entry clearance)',
      story: 'Software engineer joining a licensed sponsor. CoS issued almost 3 months ago; English evidence still outstanding.',
      case: {
        route: 'SKILLED_WORKER', insideUk: false, applicantDob: '1991-04-12', passportExpiry: d(1400),
        cosIssued: d(-80), jobStart: d(60), sponsorApproved: true, occupationEligible: true,
        salary: 45000, goingRate: 38000, salaryVerified: true, englishVerified: false,
        tbRequired: true, tbIssued: d(-40),
        docs: { ...all(['passport', 'cos', 'sponsor', 'job', 'tb']), english: 'missing' },
      },
    },
    {
      expectedRisk: 'red',
      summary: 'Priya Sharma: Skilled Worker (extension)',
      story: 'Extension with a new sponsor. Current visa expires in 9 days and the new CoS reference has not arrived.',
      case: {
        route: 'SKILLED_WORKER', insideUk: true, currentVisaExpiry: d(9), applicantDob: '1988-09-30', passportExpiry: d(2000),
        cosIssued: d(-5), jobStart: d(30), sponsorApproved: true, occupationEligible: true,
        salary: 52000, goingRate: 41000, salaryVerified: true, englishVerified: true,
        docs: { ...all(['passport', 'sponsor', 'english']), job: 'received', cos: 'missing' },
      },
    },
    {
      expectedRisk: 'green',
      summary: 'Maria Santos: Spouse visa (entry clearance)',
      story: 'Married to a British citizen. All evidence verified; application planned for next month.',
      case: {
        route: 'PARTNER', relationshipType: 'MARRIED', insideUk: false, plannedApplicationDate: d(30),
        applicantDob: '1990-02-14', partnerDob: '1988-07-03', passportExpiry: d(1100),
        income: 34000, englishVerified: true,
        docs: all(['passport', 'partner_status', 'marriage_cert', 'relationship', 'financial', 'english']),
      },
    },
    {
      expectedRisk: 'red',
      summary: 'Daniel Okafor: Fiancé visa (marriage deadline)',
      story: 'Arrived on a fiancé visa nearly 6 months ago. The wedding is booked after the 6-month deadline.',
      case: {
        route: 'PARTNER', relationshipType: 'FIANCE', insideUk: true, arrivalDate: d(-170), plannedMarriageDate: d(30),
        applicantDob: '1993-11-21', partnerDob: '1994-01-08', passportExpiry: d(900),
        income: 30500, englishVerified: true,
        docs: all(['passport', 'partner_status', 'relationship', 'financial', 'english']),
      },
    },
    {
      expectedRisk: 'red',
      summary: 'Li Wei: Student visa (London)',
      story: 'Master\'s student starting in London. Planning to apply next week, but the bank statement is already 35 days old.',
      case: {
        route: 'STUDENT', insideUk: false, studyInLondon: true, applicantDob: '2001-06-05', passportExpiry: d(1500),
        courseStart: d(75), plannedApplicationDate: d(5), courseMonths: 12, tuitionUnpaid: 9000, fundsHeld: 25000,
        fundsHeldFrom: d(-80), bankStatementDate: d(-35), englishVerified: true,
        docs: all(['passport', 'cas', 'offer', 'tuition', 'living', 'english']),
      },
    },
    {
      expectedRisk: 'amber',
      summary: 'Sofia Rossi: Student visa (under 18)',
      story: '17-year-old sixth-form student funded by her aunt. Waiting 10 days for the sponsor consent letter.',
      case: {
        route: 'STUDENT', insideUk: false, studyInLondon: false, applicantDob: yearsAgo(17, 100), passportExpiry: d(1200),
        courseStart: d(150), courseMonths: 9, tuitionUnpaid: 0, fundsHeld: 12000,
        fundsHeldFrom: d(-40), bankStatementDate: d(-5), englishVerified: true, financialSponsor: true,
        awaitingClientSince: d(-10),
        docs: { ...all(['passport', 'cas', 'offer', 'tuition', 'living', 'english']), parental_consent: 'received', sponsor_consent: 'missing' },
      },
    },
    {
      expectedRisk: 'green',
      summary: 'Tom Becker: Skilled Worker (entry clearance)',
      story: 'Nurse with a licensed NHS trust sponsor. Everything verified, application booked for next week.',
      case: {
        route: 'SKILLED_WORKER', insideUk: false, plannedApplicationDate: d(7), applicantDob: '1995-03-17', passportExpiry: d(2500),
        cosIssued: d(-10), jobStart: d(80), sponsorApproved: true, occupationEligible: true,
        salary: 43000, goingRate: 32000, salaryVerified: true, englishVerified: true,
        docs: all(['passport', 'cos', 'sponsor', 'job', 'english']),
      },
    },
  ];
}
