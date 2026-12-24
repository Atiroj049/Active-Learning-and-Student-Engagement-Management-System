// shortcut: mock of the central reference data (IF01 from P1/P2, TBD-02); replace with the imported reference tables.
export const OUTCOME_VERSION = '2569.2';

// P5 owns activity_type (MD12)
export const ACTIVITY_TYPES = [
  { code: 'training', label: 'อบรม' },
  { code: 'camp', label: 'ค่าย' },
  { code: 'seminar', label: 'สัมมนา' },
  { code: 'volunteer', label: 'จิตอาสา' },
];

export const PLOS = [
  { code: 'PLO1', label: 'ประยุกต์ความรู้คณิตศาสตร์และวิทยาการคอมพิวเตอร์' },
  { code: 'PLO2', label: 'ออกแบบและพัฒนาซอฟต์แวร์ตามความต้องการ' },
  { code: 'PLO3', label: 'บริหารโครงการซอฟต์แวร์' },
  { code: 'PLO4', label: 'ทำงานเป็นทีมและสื่อสารอย่างมีประสิทธิภาพ' },
];

export const COURSES = [
  {
    code: 'ENGSE203', label: 'การเขียนโปรแกรมเว็บ',
    clos: [
      { code: 'CLO1', label: 'อธิบายสถาปัตยกรรมเว็บ' },
      { code: 'CLO2', label: 'พัฒนาหน้าเว็บแบบ Responsive' },
      { code: 'CLO3', label: 'พัฒนาเว็บแอปที่เชื่อมฐานข้อมูล' },
    ],
  },
];

// Terms as shown on the approved wireframe (07); the real dates come with IF01
export const TERMS = [
  { academicYear: 'AY2569', term: '1', startsOn: '2026-06-01', endsOn: '2026-10-31' },
  { academicYear: 'AY2569', term: '2', startsOn: '2026-11-01', endsOn: '2027-03-31' },
  { academicYear: 'AY2569', term: '3', startsOn: '2027-04-01', endsOn: '2027-05-31' },
];
