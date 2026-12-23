import { prisma } from '../src/lib/prisma';
import { slugify } from '../src/modules/departments/departments.validator';

// name, icon, colour, description. Seeded as starting data only: the Church Clerk can edit, archive or add more.
const DEPARTMENTS: [string, string, string, string][] = [
  ['Personal Ministries', '\u{1F91D}', '#1d5f8a', 'Witnessing, outreach and soul winning.'],
  ['Sabbath School', '\u{1F4D6}', '#c99a2e', 'Weekly Bible study and fellowship for every age.'],
  ['Youth Ministries', '\u{26A1}', '#7c3aed', 'Discipleship, leadership and service for young people.'],
  ["Adventist Men's Ministries", '\u{1F6E1}', '#0f766e', 'Fellowship, mentorship and service among men.'],
  ["Adventist Women's Ministries", '\u{1F338}', '#be185d', 'Spiritual growth and support among women.'],
  ["Children's Ministries", '\u{1F9F8}', '#ea580c', 'Nurturing faith in children.'],
  ['Communication', '\u{1F4E1}', '#0284c7', 'Church media, announcements and public information.'],
  ['Stewardship', '\u{1F331}', '#15803d', 'Faithful use of time, talents and resources.'],
  ['Health Ministries', '\u{1FA7A}', '#dc2626', 'Wellness education and health outreach.'],
  ['Family Ministries', '\u{1F3E1}', '#b45309', 'Strengthening marriages and households.'],
  ['Music Ministries', '\u{1F3B6}', '#6d28d9', 'Choirs, instrumentalists and worship music.'],
  ['Community Services', '\u{1F9FA}', '#0d9488', 'Practical help for people in need.'],
  ['Religious Liberty', '\u{2696}', '#334155', 'Protecting freedom of conscience and worship.'],
  ['Education', '\u{1F393}', '#1e40af', 'Church-supported learning and scholarships.'],
  ['Deaconry', '\u{1F54A}', '#6d28d9', 'Deacons and deaconesses caring for worship and members.'],
  ['Ambassadors Club', '\u{1F9ED}', '#0f766e', 'Ministry to older teenagers and young adults.'],
  ['Pathfinder Club', '\u{26FA}', '#15803d', 'Character and skills for young people.'],
  ['Adventurers Club', '\u{1F9D2}', '#ea580c', 'Faith and discovery for young children.'],
  ['Music Coordinator', '\u{1F3BC}', '#6d28d9', 'Coordinates music in worship.'],
  ['Choir', '\u{1F3A4}', '#7c3aed', 'Choral worship ministry.'],
  ['Prayer Ministry', '\u{1F64F}', '#1d5f8a', 'Organises prayer across the church.'],
  ['Chaplaincy', '\u{1F49B}', '#c99a2e', 'Spiritual care in schools and institutions.'],
  ['Adventist Possibilities', '\u{267F}', '#0284c7', 'Inclusion and support for every ability.'],
  ['Camp Planning Committee', '\u{1F3D5}', '#b45309', 'Plans camp meetings and retreats.'],
  ['Nurture and Retention', '\u{1FAB4}', '#15803d', 'Helps members grow and stay connected.'],
  ['Women of Faith Ministries', '\u{1F339}', '#be185d', 'Fellowship and faith for women.'],
  ['Church Development Committee', '\u{1F3D7}', '#334155', 'Church building and development projects.'],
  ['Interest Coordinator', '\u{1F50E}', '#0d9488', 'Follows up people interested in the faith.'],
  ['Vocational Bible Study', '\u{1F4D5}', '#c99a2e', 'Bible study programmes.'],
  ['Publishing', '\u{1F4DA}', '#1e40af', 'Christian literature.'],
  ['Voice of Prophecy', '\u{1F4FB}', '#dc2626', 'Bible correspondence and media outreach.'],
];

async function main() {
  let added = 0, filled = 0, order = 0;
  for (const [name, icon, color, description] of DEPARTMENTS) {
    order += 1;
    const ex = await prisma.department.findUnique({ where: { name } });
    if (!ex) {
      await prisma.department.create({ data: { name, slug: slugify(name), icon, color, description, isSeeded: true, sortOrder: order } });
      added += 1;
    } else {
      await prisma.department.update({ where: { id: ex.id }, data: { slug: ex.slug ?? slugify(name), icon: ex.icon ?? icon, color: ex.color ?? color, description: ex.description ?? description, isSeeded: true } });
      filled += 1;
    }
  }
  console.log(`Departments seeded: ${added} added, ${filled} already existed (blank fields filled).`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());