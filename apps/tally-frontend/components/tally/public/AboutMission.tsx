import Section, { Heading } from './Section'
import Reveal from './Reveal'
import { SECTION_BG } from '../../../lib/tallySite'

export default function AboutMission() {
  return (
    <Section id="mission" bg={SECTION_BG.about}>
      <Heading eyebrow="The Mission" title="More than screens. A greater vision for ministry." />
      <div className="mx-auto grid max-w-5xl items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Reveal variant="left">
          <div className="space-y-4 text-base text-gray-700">
            <p>SDA Church Crater is embarking on an important initiative to acquire two P2.5 Indoor LED Display Screens at a total project cost of <strong className="text-gray-900">KSh 956,000</strong>, inclusive of installation.</p>
            <p>This initiative goes beyond replacing our previous projection equipment. It represents our commitment to embracing technology as a tool for evangelism, worship, discipleship and community engagement.</p>
            <p>The proposed LED displays will provide a clearer, more vibrant and flexible visual experience, enabling the church to communicate the Gospel more effectively during worship services, Bible studies, evangelistic campaigns and special programmes.</p>
            <p>We envision a church where technology complements ministry, strengthens participation and creates opportunities to connect with people beyond our physical walls.</p>
          </div>
        </Reveal>
        <Reveal variant="right" delay={150}>
          <div className="rounded-2xl border-2 border-[#d9a441] bg-[#f5f6f8] p-6 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#d9a441]">Our vision</p>
            <p className="mt-2 text-xl font-bold italic text-gray-900">To use technology to advance the Gospel and strengthen the mission entrusted to us.</p>
          </div>
        </Reveal>
      </div>
    </Section>
  )
}