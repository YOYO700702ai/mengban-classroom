import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { fixtureRequested } from "./lib/supabase";
const WorkflowTestBar = import.meta.env.DEV
  ? lazy(() => import("./pages/dev/WorkflowTestBar"))
  : () => null;
const Landing = lazy(() => import("./pages/Landing"));

const TeacherLogin = lazy(() => import("./pages/teacher/Login"));
const TeacherLayout = lazy(() => import("./pages/teacher/TeacherLayout"));
const TeacherStudents = lazy(() => import("./pages/teacher/Students"));
const TeacherPoints = lazy(() => import("./pages/teacher/Points"));
const TeacherToday = lazy(() => import("./pages/teacher/Today"));
const TeacherSettings = lazy(() => import("./pages/teacher/Settings"));
const TeacherTasks = lazy(() => import("./pages/teacher/Tasks"));
const TeacherQuiz = lazy(() => import("./pages/teacher/Quiz"));
const TeacherBoard = lazy(() => import("./pages/teacher/Board"));
const TeacherLine = lazy(() => import("./pages/teacher/Line"));
const TeacherLineHelp = lazy(() => import("./pages/teacher/LineHelp"));
const TeacherLineFeatures = lazy(() => import("./pages/teacher/LineFeatures"));

const StudentLogin = lazy(() => import("./pages/student/Login"));
const StudentLayout = lazy(() => import("./pages/student/StudentLayout"));
const StudentHome = lazy(() => import("./pages/student/Home"));
const StudentProfile = lazy(() => import("./pages/student/Profile"));
const StudentPets = lazy(() => import("./pages/student/Pets"));
const StudentItems = lazy(() => import("./pages/student/Items"));
const StudentMall = lazy(() => import("./pages/student/Mall"));
const StudentBank = lazy(() => import("./pages/student/Bank"));
const StudentGacha = lazy(() => import("./pages/student/Gacha"));
const StudentRanking = lazy(() => import("./pages/student/Ranking"));
const StudentAdventure = lazy(() => import("./pages/student/Adventure"));
const StudentPetHome = lazy(() => import("./pages/student/PetHome"));
const StudentTasks = lazy(() => import("./pages/student/StudentTasks"));
const PetDemo = lazy(() => import("./pages/student/PetDemo"));
const CollectionPreview = import.meta.env.DEV
  ? lazy(() => import("./pages/dev/CollectionPreview"))
  : () => null;
const ClosuresPreview = import.meta.env.DEV
  ? lazy(() => import("./pages/dev/ClosuresPreview"))
  : () => null;
const EconomyPreview = import.meta.env.DEV
  ? lazy(() => import("./pages/dev/EconomyPreview"))
  : () => null;
const LineMessagingPreview = import.meta.env.DEV
  ? lazy(() => import("./pages/dev/LineMessagingPreview"))
  : () => null;

export default function App() {
  return (
    <Suspense
      fallback={
        <p role="status" className="p-8 text-center text-board">
          正在開啟頁面…
        </p>
      }
    >
      {import.meta.env.DEV && fixtureRequested && <WorkflowTestBar />}
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/teacher/login" element={<TeacherLogin />} />
        <Route path="/student/login" element={<StudentLogin />} />
        {import.meta.env.DEV && <Route path="/dev/line-messaging-preview" element={<LineMessagingPreview />} />}
        {import.meta.env.DEV && (
          <Route
            path="/dev/collection-preview"
            element={<CollectionPreview />}
          />
        )}
        {import.meta.env.DEV && (
          <Route
            path="/dev/line-setup-preview"
            element={
              <TeacherLine
                preview={{
                  classId: "preview-class-id",
                  className: "三年甲班",
                }}
              />
            }
          />
        )}
        {import.meta.env.DEV && (
          <Route
            path="/dev/line-control-preview"
            element={
              <TeacherLineFeatures
                preview={{
                  classId: "preview-class-id",
                  className: "三年甲班",
                  lineConnected: true,
                }}
              />
            }
          />
        )}
        <Route path="/teacher/line/help/:topic" element={<TeacherLineHelp />} />
        {import.meta.env.DEV && (
          <Route path="/dev/closures-preview" element={<ClosuresPreview />} />
        )}
        {import.meta.env.DEV && (
          <Route path="/dev/economy-preview" element={<EconomyPreview />} />
        )}

        <Route path="/teacher" element={<TeacherLayout />}>
          <Route index element={<Navigate to="today" replace />} />
          <Route path="today" element={<TeacherToday />} />
          <Route path="settings" element={<TeacherSettings />} />
          <Route path="students" element={<TeacherStudents />} />
          <Route path="points" element={<TeacherPoints />} />
          <Route path="tasks" element={<TeacherTasks />} />
          <Route path="quiz" element={<TeacherQuiz />} />
          <Route path="board" element={<TeacherBoard />} />
          <Route path="line" element={<TeacherLine />} />
          <Route path="line-control" element={<TeacherLineFeatures />} />
          <Route
            path="linefn"
            element={<Navigate to="../line-control" replace />}
          />
        </Route>

        <Route path="/student" element={<StudentLayout />}>
          <Route index element={<Navigate to="home" replace />} />
          <Route path="home" element={<StudentHome />} />
          <Route path="profile" element={<StudentProfile />} />
          <Route path="pets" element={<StudentPets />} />
          <Route path="items" element={<StudentItems />} />
          <Route path="mall" element={<StudentMall />} />
          <Route path="bank" element={<StudentBank />} />
          <Route path="gacha" element={<StudentGacha />} />
          <Route path="ranking" element={<StudentRanking />} />
          <Route path="adventure" element={<StudentAdventure />} />
          <Route path="pethome" element={<StudentPetHome />} />
          <Route path="tasks" element={<StudentTasks />} />
          <Route path="petdemo" element={<PetDemo />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
