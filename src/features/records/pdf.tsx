import { Fragment } from 'react';
import { Document, Page, StyleSheet, Text, pdf } from '@react-pdf/renderer';
import { clinicalNoteFields, patientName, type ClinicalRecord, type PatientAssignment } from './api';

const styles = StyleSheet.create({
  page: { padding: 42, fontSize: 11, lineHeight: 1.45, fontFamily: 'Helvetica' },
  title: { fontSize: 19, fontFamily: 'Helvetica-Bold', marginBottom: 12 },
  heading: { fontFamily: 'Helvetica-Bold', marginTop: 12 },
  footer: { position: 'absolute', bottom: 22, left: 42, right: 42, textAlign: 'center', fontSize: 9 },
});

export function renderRecordPdf(record: ClinicalRecord, patient: PatientAssignment) {
  return pdf(
    <Document title="Expediente clínico" language="es-MX">
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>Expediente clínico</Text>
        <Text>Paciente: {patientName(patient)}</Text>
        {patient.controlNumber && <Text>Número de control: {patient.controlNumber}</Text>}
        <Text>Versión {record.version}</Text>
        <Text style={styles.heading}>Número de sesiones: {record.sessionCount}</Text>
        {clinicalNoteFields.map(([name, heading]) => (
          <Fragment key={name}>
            <Text style={styles.heading} minPresenceAhead={20}>{heading}</Text>
            <Text>{record[name] || 'Sin registrar'}</Text>
          </Fragment>
        ))}
        <Text fixed style={styles.footer}>Documento clínico confidencial</Text>
      </Page>
    </Document>,
  ).toBlob();
}
