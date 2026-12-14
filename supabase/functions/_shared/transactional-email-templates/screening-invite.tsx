import * as React from 'npm:react@18.3.1'
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

interface Props {
  candidateName?: string
  testName?: string
  description?: string
  candidateEmail?: string
  accessCode?: string
  durationMinutes?: number
  opensAt?: string
  closesAt?: string
  isDraft?: boolean
}

const SCREENING_URL = 'https://app.nextsteped.com/screening'

function formatSchedule(value?: string) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return `${new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(date)} UTC`
}

const Email = ({
  candidateName,
  testName = 'your screening test',
  description,
  candidateEmail = '',
  accessCode = '',
  durationMinutes,
  opensAt,
  closesAt,
  isDraft = false,
}: Props) => {
  const opens = formatSchedule(opensAt)
  const closes = formatSchedule(closesAt)

  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>{`Your access details for ${testName}`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Text style={brand}>NextStep</Text>
          <Heading style={heading}>You&apos;re invited to take {testName}</Heading>
          <Text style={text}>{candidateName ? `Hi ${candidateName},` : 'Hi there,'}</Text>
          <Text style={text}>
            You have been registered for <strong>{testName}</strong>. Use the
            credentials below to open your screening test.
          </Text>
          {description ? <Text style={descriptionStyle}>{description}</Text> : null}

          <Section style={detailsBox}>
            <Text style={detailLabel}>Registered email</Text>
            <Text style={detailValue}>{candidateEmail}</Text>
            <Text style={detailLabel}>4-digit access code</Text>
            <Text style={codeValue}>{accessCode}</Text>
          </Section>

          <Text style={notice}>
            <strong>Desktop or laptop only.</strong> This test cannot be opened on a
            phone or tablet. Sign in on the computer you will take the test on: the
            test is tied to the first browser you sign in with.
          </Text>

          {durationMinutes || opens || closes ? (
            <Section style={scheduleBox}>
              <Text style={scheduleHeading}>Test schedule</Text>
              {durationMinutes ? <Text style={scheduleRow}>Duration: {durationMinutes} minutes</Text> : null}
              {opens ? <Text style={scheduleRow}>Opens: {opens}</Text> : null}
              {closes ? <Text style={scheduleRow}>Closes: {closes}</Text> : null}
            </Section>
          ) : null}

          {isDraft || (opensAt && new Date(opensAt).getTime() > Date.now()) ? (
            <Text style={notice}>
              The test is not open yet. You can sign in to review its details;
              the test sections become available when the administrator opens it.
            </Text>
          ) : null}

          <Section style={{ textAlign: 'center', margin: '28px 0 8px' }}>
            <Button style={button} href={SCREENING_URL}>Open screening test</Button>
          </Section>
          <Text style={step}>1. On a desktop or laptop computer, open the screening portal using the button above.</Text>
          <Text style={step}>2. Enter your registered email and access code exactly as shown.</Text>
          <Text style={step}>3. Follow the section instructions. Once a section is finished, you cannot return to it.</Text>

          <Hr style={hr} />
          <Text style={footer}>
            Keep your access code private. If you weren&apos;t expecting this
            invitation, contact the test administrator rather than sharing this email.
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: Email,
  subject: (data: Record<string, any>) => `Invitation: ${data?.testName || 'your screening test'}`,
  displayName: 'Screening test invitation',
  previewData: {
    candidateName: 'Asha Rao',
    testName: 'Graduate Engineering Screening',
    description: 'A short assessment of aptitude, programming and communication skills.',
    candidateEmail: 'asha@example.com',
    accessCode: '4821',
    durationMinutes: 60,
    opensAt: '2026-12-15T09:00:00Z',
    closesAt: '2026-12-20T18:00:00Z',
    isDraft: true,
  },
} satisfies TemplateEntry

const main = {
  backgroundColor: '#ffffff',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif",
}
const container = { padding: '28px 24px', maxWidth: '560px', margin: '0 auto' }
const brand = {
  fontSize: '13px',
  letterSpacing: '1.5px',
  textTransform: 'uppercase' as const,
  color: '#3944b8',
  fontWeight: 700,
  margin: '0 0 12px',
}
const heading = { fontSize: '24px', lineHeight: '1.3', color: '#14161f', margin: '0 0 16px' }
const text = { fontSize: '15px', lineHeight: '1.6', color: '#3d4152' }
const descriptionStyle = { ...text, whiteSpace: 'pre-wrap' as const }
const detailsBox = {
  backgroundColor: '#f3f4fb',
  border: '1px solid #dcdff5',
  borderRadius: '10px',
  padding: '16px',
  textAlign: 'center' as const,
  margin: '24px 0',
}
const detailLabel = {
  fontSize: '12px',
  textTransform: 'uppercase' as const,
  letterSpacing: '1px',
  color: '#6b7086',
  margin: '0 0 4px',
}
const detailValue = { fontSize: '16px', color: '#14161f', margin: '0 0 16px', wordBreak: 'break-word' as const }
const codeValue = {
  fontSize: '30px',
  fontWeight: 700,
  letterSpacing: '6px',
  color: '#3944b8',
  margin: 0,
  fontFamily: 'monospace',
}
const scheduleBox = { borderTop: '1px solid #e6e7ef', borderBottom: '1px solid #e6e7ef', padding: '12px 0', margin: '20px 0' }
const scheduleHeading = { fontSize: '14px', fontWeight: 700, color: '#14161f', margin: '0 0 6px' }
const scheduleRow = { fontSize: '14px', lineHeight: '1.5', color: '#3d4152', margin: '0 0 4px' }
const notice = { fontSize: '14px', lineHeight: '1.5', color: '#6b4d16', backgroundColor: '#fff8e8', padding: '12px', borderRadius: '8px' }
const button = {
  backgroundColor: '#3944b8',
  color: '#ffffff',
  borderRadius: '8px',
  padding: '12px 26px',
  fontSize: '15px',
  fontWeight: 600,
  textDecoration: 'none',
}
const step = { fontSize: '14px', lineHeight: '1.5', color: '#3d4152', margin: '0 0 6px' }
const hr = { borderColor: '#e6e7ef', margin: '28px 0 16px' }
const footer = { fontSize: '12px', color: '#8a8fa3', lineHeight: '1.5' }
