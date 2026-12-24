// Usage: npm run seed-demo   → adds the wireframe's sample activities for organizer T001 (skips if T001 already has any)
import { createDb, migrate } from '../src/db.js';
import { ActivityRepository } from '../src/modules/activity/activity.repository.js';
import { validateActivity } from '../src/modules/activity/activity.validation.js';

const db = createDb(process.env.DATABASE_URL!);
await migrate(db);
const repo = new ActivityRepository(db);
if ((await repo.list('T001', { mine: true })).length) {
  console.log('T001 already has activities, nothing added');
  process.exit(0);
}
const source = 'ประกาศ มทร.ล้านนา เรื่อง การออกใบรับรองเข้าร่วมกิจกรรมเสริมหลักสูตร พ.ศ. 2567 ข้อ 8';
const approval = { needsApproval: true, approvalRef: 'วศ 0654.12/2569-118', unitActivityCode: 'ENG-SE-69-031' };
const samples = [
  { name: 'ค่ายพัฒนาเว็บแอปพลิเคชันด้วย Next.js', activityType: 'camp', location: 'ห้อง SE-401 อาคารวิศวกรรมศาสตร์', capacity: 40, open: true,
    goal: 'นักศึกษาสร้างเว็บแอปที่มีการยืนยันตัวตนและเชื่อมฐานข้อมูลได้ 1 ระบบ และนำเสนอผลงานเป็นทีมได้',
    days: [{ day: '2027-01-16', startsAt: '09:00', endsAt: '16:00', maxHours: 6 }, { day: '2027-01-17', startsAt: '13:00', endsAt: '16:00', maxHours: 3 }],
    outcomes: [{ kind: 'PLO', code: 'PLO2' }, { kind: 'PLO', code: 'PLO4' }, { kind: 'CLO', code: 'CLO3', courseCode: 'ENGSE203' }] },
  { name: 'อบรม Git และการทำงานเป็นทีมด้วย Pull Request', activityType: 'training', location: 'ห้อง SE-305', capacity: null, open: true,
    goal: 'นักศึกษาใช้ branch และ Pull Request ทำงานร่วมกันได้',
    days: [{ day: '2027-01-23', startsAt: '13:00', endsAt: '16:00', maxHours: 3 }], outcomes: [{ kind: 'PLO', code: 'PLO4' }] },
  { name: 'สัมมนาเส้นทางอาชีพวิศวกรซอฟต์แวร์', activityType: 'seminar', location: 'หอประชุมคณะ', capacity: 60, open: false,
    goal: 'นักศึกษาวางแผนเส้นทางอาชีพของตนเองได้',
    days: [{ day: '2027-01-30', startsAt: '09:00', endsAt: '12:00', maxHours: 3 }], outcomes: [] },
];
for (const s of samples) {
  const { value, errors } = validateActivity({ ...s, ...approval, countsHours: true, hoursCriteriaSource: source });
  if (!value) throw new Error(JSON.stringify(errors));
  const id = await repo.create('T001', value);
  await repo.setRegistrationOpen(id, s.open);
}
const { value } = validateActivity({
  name: 'จิตอาสาปรับปรุงห้องปฏิบัติการคอมพิวเตอร์', activityType: 'volunteer', location: 'ห้องปฏิบัติการ SE-201',
  goal: 'ติดตั้งระบบใหม่ให้เครื่องในห้องปฏิบัติการพร้อมใช้สำหรับภาคเรียนใหม่', needsApproval: false, countsHours: false,
  capacity: 20, days: [{ day: '2026-12-05', startsAt: '08:30', endsAt: '12:00' }], outcomes: [],
});
await repo.create('T001', value!);
console.log(`added ${samples.length + 1} demo activities for T001`);
await db.end();
