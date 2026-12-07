import { masteryBand, type AcademicDashboardModel, type CodingStudent, type TheoryStudent } from "@/lib/academicDashboard";
import AcademicMasteryHeatmap from "./AcademicMasteryHeatmap";

export default function AcademicCodingHeatmap({ units, students, onStudentSelect }: {
  units: AcademicDashboardModel["coding"]["units"];
  students: CodingStudent[];
  onStudentSelect: (student: CodingStudent) => void;
}) {
  const mappedStudents: TheoryStudent[] = students.map((student) => ({
    id: student.id, name: student.name, email: student.email, mastery: null,
    unitsCompleted: 0, totalUnits: units.length, assessmentAverage: null, improvement: null,
    concepts: student.exercises.map((exercise) => ({
      id: exercise.id, name: exercise.title, score: exercise.bestTestAccuracy,
      band: exercise.bestTestAccuracy === null ? null : masteryBand(exercise.bestTestAccuracy),
    })),
  }));
  const mappedUnits = units.map((unit) => ({
    id: unit.id, label: unit.label, average: unit.average, concepts: unit.problems,
    distribution: { beginner: 0, developing: 0, proficient: 0, expert: 0 }, sampleCount: 0,
  }));
  return <AcademicMasteryHeatmap kind="coding" units={mappedUnits} students={mappedStudents} onStudentSelect={(row) => {
    const student = students.find((item) => item.id === row.id);
    if (student) onStudentSelect(student);
  }} />;
}