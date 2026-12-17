import { useCallback, useEffect, useState } from 'react';
import teacherSignature from './assets/teacher-signature.png?inline';

const blankGrade = { studentId: '', subjectId: '', term: 'Term 1', score: '' };
const roleOptions = ['student', 'teacher'];

function RoleChoice({ label, value, onChange }) {
  return (
    <fieldset className="role-choice">
      <legend>{label}</legend>
      <div className="role-choice-options">
        {roleOptions.map((role) => (
          <button
            key={role}
            type="button"
            className={value === role ? 'role-choice-option selected' : 'role-choice-option'}
            aria-pressed={value === role}
            onClick={() => onChange(role)}
          >
            {role === 'student' ? 'Student' : 'Teacher'}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function GradeTable({ grades, role, onView, onEdit, onDelete, onClaim, pendingClaimIds = new Set() }) {
  if (!grades.length) {
    return (
      <div className="empty-state">
        <span className="empty-state-icon">▤</span>
        <strong>No grades yet</strong>
        <span>Grades will appear here when they are available.</span>
      </div>
    );
  }

  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {role === 'teacher' && <th>STUDENT</th>}
            <th>SUBJECT</th><th>TERM</th><th>SCORE</th><th>STATUS</th><th className="table-actions-heading">ACTION</th>
          </tr>
        </thead>
        <tbody>
          {grades.map((grade) => (
            <tr key={grade._id}>
              {role === 'teacher' && <td><div className="student-cell"><span className="avatar tiny">{grade.student.name.charAt(0).toUpperCase()}</span><span>{grade.student.name}<small>{grade.student.email}</small></span></div></td>}
              <td><strong>{grade.subject.name}</strong></td>
              <td>{grade.term}</td>
              <td><strong>{grade.score}</strong></td>
              <td><span className={`status-badge ${grade.score >= 85 ? 'excellent' : grade.score >= 60 ? 'good' : 'needs-work'}`}>{grade.score >= 85 ? 'Excellent' : grade.score >= 60 ? 'Good' : 'Needs support'}</span></td>
              <td className="table-actions">
                <button className="button table-button" onClick={() => onView(grade)}>View</button>
                {role === 'teacher' && <>
                  <button className="icon-action" aria-label="Edit grade" title="Edit grade" onClick={() => onEdit(grade)}>✎</button>
                  <button className="icon-action delete-action" aria-label="Delete grade" title="Delete grade" onClick={() => onDelete(grade)}>×</button>
                </>}
                {role === 'student' && <button className="button table-button" onClick={() => onClaim(grade)} disabled={pendingClaimIds.has(grade._id)}>{pendingClaimIds.has(grade._id) ? 'Claim pending' : 'Claim grade'}</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TrendChart({ grades, average }) {
  const recentGrades = [...grades].slice(0, 8).reverse();
  if (!recentGrades.length) return <div className="empty-state">Grade trend will appear when grades are added.</div>;

  const chartPoints = recentGrades.map((grade, index) => {
    const x = 52 + (index * 420) / Math.max(recentGrades.length - 1, 1);
    const y = 20 + (100 - grade.score) * 1.5;
    return { x, y, grade };
  });
  const line = chartPoints.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
  const area = `${line} L ${chartPoints[chartPoints.length - 1].x} 170 L ${chartPoints[0].x} 170 Z`;
  const averageY = average === null ? null : 20 + (100 - average) * 1.5;

  return (
    <div className="trend-chart">
      <div className="chart-legend"><span><i className="legend-dot blue-dot" /> Grades</span><span><i className="legend-dot green-dot" /> Class average</span></div>
      <svg viewBox="0 0 500 220" role="img" aria-label="Recent grade scores trend from zero to one hundred">
        <defs><linearGradient id="trendFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#2868ff" stopOpacity=".17" /><stop offset="100%" stopColor="#2868ff" stopOpacity=".015" /></linearGradient></defs>
        {[100, 75, 50, 25, 0].map((score) => {
          const y = 20 + (100 - score) * 1.5;
          return <g key={score}><line x1="48" x2="480" y1={y} y2={y} className="chart-gridline" /><text x="38" y={y + 3} textAnchor="end" className="chart-axis-label">{score}</text></g>;
        })}
        {averageY !== null && <line x1="48" x2="480" y1={averageY} y2={averageY} className="average-line" />}
        <path d={area} fill="url(#trendFill)" />
        <path d={line} className="trend-line" />
        {chartPoints.map(({ x, y, grade }) => (
          <g key={grade._id}><circle cx={x} cy={y} r="4" className="trend-point" /><title>{`${grade.subject.name}: ${grade.score}%`}</title></g>
        ))}
        {chartPoints.map(({ x, grade }, index) => index % 2 === 0 || index === chartPoints.length - 1
          ? <text key={grade._id} x={x} y="194" textAnchor="middle" className="chart-axis-label">{grade.createdAt ? new Date(grade.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : grade.term}</text>
          : null)}
      </svg>
    </div>
  );
}

function App() {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('grade-user')); } catch { return null; }
  });
  const [token, setToken] = useState(() => localStorage.getItem('grade-token'));
  const [page, setPage] = useState('dashboard');
  const [grades, setGrades] = useState([]);
  const [reportGrades, setReportGrades] = useState([]);
  const [gradeClaims, setGradeClaims] = useState([]);
  const [claimGrade, setClaimGrade] = useState(null);
  const [claimReason, setClaimReason] = useState('');
  const [subjects, setSubjects] = useState([]);
  const [students, setStudents] = useState([]);
  const [classAverages, setClassAverages] = useState([]);
  const [overview, setOverview] = useState({ totalStudents: 0, totalSubjects: 0, totalGrades: 0, classAverage: null });
  const [average, setAverage] = useState(null);
  const [reportStudent, setReportStudent] = useState(null);
  const [reportTerm, setReportTerm] = useState('Term 1');
  const [selectedGrade, setSelectedGrade] = useState(null);
  const [gradeDetailReturnPage, setGradeDetailReturnPage] = useState('grades');
  const [gradeForm, setGradeForm] = useState(blankGrade);
  const [gradeEditForm, setGradeEditForm] = useState({ score: '', term: '' });
  const [subjectName, setSubjectName] = useState('');
  const [loginForm, setLoginForm] = useState({ email: '', password: '', role: 'teacher' });
  const [registerForm, setRegisterForm] = useState({ name: '', email: '', password: '', confirmPassword: '', role: 'student' });
  const [authError, setAuthError] = useState('');
  const [registerError, setRegisterError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0 });
  const [subjectFilter, setSubjectFilter] = useState('');
  const [termFilter, setTermFilter] = useState('');

  const api = useCallback(async (path, options = {}) => {
    const response = await fetch(path, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers
      }
    });
    const result = response.status === 204 ? null : await response.json();
    if (!response.ok) throw new Error(result?.error || 'Request failed');
    return result;
  }, [token]);

  const loadData = useCallback(async () => {
    if (!token || !user) return;
    setLoading(true);
    setError('');
    try {
      const gradeParams = new URLSearchParams({ page: String(pagination.page), limit: String(pagination.limit) });
      if (subjectFilter) gradeParams.set('subjectId', subjectFilter);
      if (termFilter) gradeParams.set('term', termFilter);
      const requests = [
        api(`/api/grades?${gradeParams}`),
        api('/api/subjects')
      ];
      if (user.role === 'teacher') {
        requests.push(api('/api/students'), api('/api/analytics/overview'), api('/api/analytics/class-averages'));
      } else {
        requests.push(api('/api/reports/me'));
      }
      requests.push(api(user.role === 'teacher' ? '/api/grade-claims' : '/api/grade-claims/me'));
      const [gradeData, subjectData, ...roleData] = await Promise.all(requests);
      setGrades(gradeData.grades);
      setPagination(gradeData.pagination);
      setSubjects(subjectData.subjects);
      if (user.role === 'teacher') {
        const [studentData, overviewData, averagesData, claimData] = roleData;
        setStudents(studentData.students);
        setOverview(overviewData);
        setClassAverages(averagesData.averages);
        setGradeClaims(claimData.claims);
        setReportGrades([]);
        setAverage(null);
      } else {
        const [reportData, claimData] = roleData;
        setStudents([]);
        setReportGrades(reportData.grades);
        setAverage(reportData.average);
        setGradeClaims(claimData.claims);
        setReportTerm('All terms');
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [api, pagination.limit, pagination.page, subjectFilter, termFilter, token, user]);

  useEffect(() => { loadData(); }, [loadData]);

  const loadClaims = useCallback(async () => {
    if (!token || !user) return;
    setClaimsLoading(true);
    setError('');
    try {
      const path = user.role === 'teacher' ? '/api/grade-claims' : '/api/grade-claims/me';
      const result = await api(path);
      setGradeClaims(result.claims);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setClaimsLoading(false);
    }
  }, [api, token, user]);

  useEffect(() => {
    if (page === 'claims') loadClaims();
  }, [loadClaims, page]);

  const finishLogin = (accessToken, signedInUser) => {
    localStorage.setItem('grade-token', accessToken);
    localStorage.setItem('grade-user', JSON.stringify(signedInUser));
    setToken(accessToken);
    setUser(signedInUser);
    setPage('dashboard');
    setError('');
  };

  const submitLogin = async (event) => {
    event.preventDefault();
    setAuthError('');
    setAuthNotice('');
    try {
      const result = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(loginForm) });
      finishLogin(result.accessToken, result.user);
    } catch (requestError) {
      setAuthError(requestError.message);
    }
  };

  const submitRegistration = async (event) => {
    event.preventDefault();
    setRegisterError('');
    setAuthNotice('');
    if (registerForm.password !== registerForm.confirmPassword) {
      setRegisterError('The passwords do not match.');
      return;
    }
    try {
      await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: registerForm.name,
          email: registerForm.email,
          password: registerForm.password,
          role: registerForm.role
        })
      });
      setAuthNotice(`Your ${registerForm.role} account is ready. Sign in to continue.`);
      setLoginForm({ email: registerForm.email, password: '', role: registerForm.role });
      setRegisterForm({ name: '', email: '', password: '', confirmPassword: '', role: 'student' });
    } catch (requestError) {
      setRegisterError(requestError.message);
    }
  };

  const logout = () => {
    localStorage.removeItem('grade-token');
    localStorage.removeItem('grade-user');
    setToken(null);
    setUser(null);
    setPage('dashboard');
    setGrades([]);
    setReportGrades([]);
    setStudents([]);
    setError('');
  };

  const submitGrade = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      const result = await api('/api/grades', {
        method: 'POST',
        body: JSON.stringify({ ...gradeForm, score: Number(gradeForm.score) })
      });
      setNotice(`Grade saved for ${result.grade.student.name}.`);
      setGradeForm(blankGrade);
      setPage('grades');
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const submitSubject = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      await api('/api/subjects', { method: 'POST', body: JSON.stringify({ name: subjectName }) });
      setSubjectName('');
      setNotice('Subject added successfully.');
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const openGrade = async (grade) => {
    setError('');
    setGradeDetailReturnPage('grades');
    try {
      const result = await api(`/api/grades/${grade._id}`);
      setSelectedGrade(result.grade);
      setGradeEditForm({ score: String(result.grade.score), term: result.grade.term });
      setPage('grade-detail');
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const beginGradeEdit = (grade, returnPage = 'grades') => {
    setSelectedGrade(grade);
    setGradeEditForm({ score: String(grade.score), term: grade.term });
    setGradeDetailReturnPage(returnPage);
    setPage('grade-detail');
    setError('');
  };

  const saveGradeEdit = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      const result = await api(`/api/grades/${selectedGrade._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ score: Number(gradeEditForm.score), term: gradeEditForm.term })
      });
      setSelectedGrade(result.grade);
      setNotice(gradeDetailReturnPage === 'claims' ? 'Grade corrected. You can now approve or reject the claim.' : 'Grade updated successfully.');
      await loadData();
      if (gradeDetailReturnPage === 'claims') setPage('claims');
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const deleteGrade = async (grade) => {
    if (!window.confirm(`Delete ${grade.student.name}'s ${grade.subject.name} grade? This cannot be undone.`)) return;
    setError('');
    setNotice('');
    try {
      await api(`/api/grades/${grade._id}`, { method: 'DELETE' });
      if (selectedGrade?._id === grade._id) setSelectedGrade(null);
      setPage('grades');
      setNotice('Grade deleted.');
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const openGradeClaim = (grade) => {
    setClaimGrade(grade);
    setClaimReason('');
    setError('');
    setNotice('');
    setPage('new-claim');
  };

  const submitGradeClaim = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      const result = await api('/api/grade-claims', {
        method: 'POST',
        body: JSON.stringify({ gradeId: claimGrade._id, reason: claimReason })
      });
      setGradeClaims((current) => [result.claim, ...current]);
      setClaimReason('');
      setClaimGrade(null);
      setNotice('Your grade claim was sent to the teacher for review.');
      setPage('claims');
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const reviewGradeClaim = async (claim, status) => {
    setError('');
    setNotice('');
    try {
      const result = await api(`/api/grade-claims/${claim._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      setGradeClaims((current) => current.map((item) => item._id === claim._id ? result.claim : item));
      setNotice(`Claim ${status}. The grade itself was not changed.`);
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const openStudentReport = async (student, term = 'Term 1') => {
    setPage('student-report');
    setReportStudent(student);
    setReportTerm(term);
    setLoading(true);
    setError('');
    try {
      const path = `/api/reports/students/${student._id}`;
      const query = term === 'All terms' ? '' : `?term=${encodeURIComponent(term)}`;
      const result = await api(`${path}${query}`);
      setReportStudent(result.student);
      setReportGrades(result.grades);
      setAverage(result.average);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  const openOwnReport = async () => {
    const term = termFilter || reportGrades[0]?.term || 'Term 1';
    setPage('my-report');
    setReportTerm(term);
    setLoading(true);
    setError('');
    try {
      const query = term === 'All terms' ? '' : `?term=${encodeURIComponent(term)}`;
      const result = await api(`/api/reports/me${query}`);
      setReportGrades(result.grades);
      setAverage(result.average);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  const visibleGrades = grades;

  if (!token || !user) {
    return (
      <main className="public-home">
        <style>{`
          .public-home{--brand:#176447;--brand-dark:#103f30;--brand-soft:#eaf5ef;--ink:#172b25;--muted:#66756e;--line:#e4ebe7;min-height:100vh;background:#fff;color:var(--ink);font-family:inherit}
          .public-home *{box-sizing:border-box}
          .public-nav{height:76px;max-width:1200px;margin:auto;padding:0 28px;display:flex;align-items:center;justify-content:space-between;gap:20px}
          .public-brand{display:flex;align-items:center;gap:12px;font-weight:800;letter-spacing:.02em;color:var(--brand-dark);text-decoration:none}
          .public-brand-mark{width:42px;height:42px;border-radius:12px;background:var(--brand);color:#fff;display:grid;place-items:center;font-size:23px;font-weight:800}
          .public-brand small{display:block;color:var(--muted);font-size:10px;letter-spacing:.13em;margin-top:3px}
          .public-nav-links{display:flex;align-items:center;gap:27px}
          .public-nav-links a{color:#53635b;text-decoration:none;font-size:14px;font-weight:600}
          .public-nav-links a:hover{color:var(--brand)}
          .public-nav-actions{display:flex;align-items:center;gap:10px}
          .public-btn{display:inline-flex;align-items:center;justify-content:center;padding:12px 19px;border-radius:9px;text-decoration:none;font-weight:700;font-size:14px;border:1px solid var(--brand);transition:.2s}
          .public-btn-primary{background:var(--brand);color:#fff}
          .public-btn-primary:hover{background:var(--brand-dark)}
          .public-btn-outline{color:var(--brand);background:#fff}
          .public-hero{background:linear-gradient(120deg,#f1f8f4 0%,#f8fbf9 58%,#e8f3ed 100%);overflow:hidden}
          .public-hero-inner{max-width:1200px;margin:auto;padding:78px 28px 82px;display:grid;grid-template-columns:1.08fr .92fr;align-items:center;gap:48px}
          .public-eyebrow{display:inline-flex;align-items:center;gap:8px;color:var(--brand);font-weight:800;font-size:12px;letter-spacing:.14em;text-transform:uppercase}
          .public-eyebrow:before{content:"";width:24px;height:2px;background:#d5a642}
          .public-hero h1{font-size:clamp(38px,5vw,61px);line-height:1.08;letter-spacing:-.045em;color:#153d2f;margin:19px 0}
          .public-hero-copy{font-size:17px;line-height:1.8;color:#617168;max-width:570px;margin:0 0 27px}
          .public-hero-actions{display:flex;gap:12px;flex-wrap:wrap}
          .public-hero-note{display:flex;gap:20px;flex-wrap:wrap;margin-top:28px;color:#52675b;font-size:13px;font-weight:600}
          .public-hero-note span:before{content:"✓";color:var(--brand);font-weight:900;margin-right:7px}
          .public-visual{position:relative;min-height:350px;display:grid;place-items:center}
          .public-visual-card{width:min(100%,440px);background:#fff;border:1px solid #e0ebe4;border-radius:22px;padding:26px;box-shadow:0 24px 70px #234d3718;transform:rotate(1deg)}
          .public-visual-top{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--line);padding-bottom:18px}
          .public-visual-title{font-weight:800;color:#234638}.public-pill{background:#eaf5ef;color:#176447;padding:7px 11px;border-radius:20px;font-size:11px;font-weight:800}
          .public-score-row{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:20px 0}
          .public-score{background:#f5f8f6;border-radius:12px;padding:14px 10px}.public-score strong{display:block;font-size:24px;color:#1b6045}.public-score small{color:#7b8981;font-size:11px}
          .public-bars{display:grid;gap:13px;margin-top:18px}.public-bar-line{display:grid;grid-template-columns:90px 1fr 35px;gap:10px;align-items:center;font-size:12px;color:#65736b}.public-bar-track{height:9px;background:#edf2ef;border-radius:20px;overflow:hidden}.public-bar-track i{display:block;height:100%;background:#31815f;border-radius:20px}
          .public-float{position:absolute;background:#fff;border:1px solid var(--line);border-radius:13px;padding:13px 16px;box-shadow:0 12px 30px #234d3718;color:#315342;font-size:12px;font-weight:800}.public-float-one{left:-8px;bottom:35px}.public-float-two{right:-8px;top:35px}
          .public-section{max-width:1200px;margin:auto;padding:78px 28px}
          .public-section-heading{text-align:center;max-width:690px;margin:0 auto 38px}.public-section-heading h2{font-size:clamp(28px,3vw,39px);line-height:1.2;letter-spacing:-.03em;color:#193d30;margin:13px 0}.public-section-heading p{color:var(--muted);line-height:1.75;margin:0}
          .public-about{display:grid;grid-template-columns:.8fr 1.2fr;gap:60px;align-items:center}
          .public-about-mark{min-height:250px;border-radius:22px;background:linear-gradient(145deg,#164d39,#267554);display:grid;place-items:center;color:#fff;font-size:110px;font-weight:900;position:relative;overflow:hidden}
          .public-about-mark:after{content:"";position:absolute;width:260px;height:260px;border:1px solid #ffffff30;border-radius:50%;right:-65px;bottom:-145px}
          .public-about h2{font-size:34px;line-height:1.2;color:#193d30;margin:14px 0}.public-about p{color:var(--muted);line-height:1.85}
          .public-feature-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:17px}
          .public-feature{padding:24px 21px;border:1px solid var(--line);border-radius:15px;background:#fff;box-shadow:0 8px 24px #183c2a08}
          .public-feature-icon{width:45px;height:45px;border-radius:12px;background:var(--brand-soft);display:grid;place-items:center;color:var(--brand);font-size:21px;font-weight:800}
          .public-feature h3{font-size:16px;margin:17px 0 8px;color:#244536}.public-feature p{font-size:13px;line-height:1.7;color:var(--muted);margin:0}
          .public-how{background:#f5f8f6}
          .public-steps{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}
          .public-step{background:#fff;border:1px solid var(--line);border-radius:15px;padding:23px}
          .public-step-number{font-size:12px;font-weight:900;color:#b1842d;letter-spacing:.1em}.public-step h3{margin:12px 0 8px;font-size:16px;color:#244536}.public-step p{font-size:13px;line-height:1.7;color:var(--muted);margin:0}
          .public-access{background:linear-gradient(135deg,#123f30,#1b6548);color:#fff;text-align:center;padding:55px 25px}
          .public-access h2{font-size:32px;margin:0 0 12px}.public-access p{color:#d6e8dd;margin:0 auto 23px;max-width:620px;line-height:1.7}.public-access .public-btn{background:#fff;color:#15543b;border-color:#fff}
          .public-auth{max-width:1200px;margin:auto;padding:76px 28px 60px;scroll-margin-top:25px}
          .public-auth-heading{text-align:center;margin-bottom:30px}.public-auth-heading h2{font-size:34px;color:#193d30;margin:12px 0 8px}.public-auth-heading p{color:var(--muted);margin:0}
          .public-home .auth-forms{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px;align-items:start}
          .public-home .auth-card{border:1px solid var(--line);border-radius:16px;box-shadow:0 12px 35px #183c2a0b;padding:27px;background:#fff}
          .public-home .auth-card-heading h3{color:#1b4936}
          .public-home .auth-card .button.primary{background:var(--brand);border-color:var(--brand)}
          .public-home .auth-card .button.success-button{background:#b58a36;border-color:#b58a36}
          .public-home .auth-copyright{text-align:center;color:#85928b;font-size:12px;margin-top:30px}
          .public-footer{border-top:1px solid var(--line);padding:25px 28px;color:#75837b;font-size:12px}
          .public-footer-inner{max-width:1200px;margin:auto;display:flex;justify-content:space-between;gap:15px;flex-wrap:wrap}
          @media(max-width:850px){.public-hero-inner{grid-template-columns:1fr;padding-top:58px}.public-visual{min-height:300px}.public-feature-grid,.public-steps{grid-template-columns:repeat(2,1fr)}.public-about{grid-template-columns:1fr;gap:30px}.public-about-mark{min-height:180px}}
          @media(max-width:620px){.public-nav{height:auto;min-height:70px;padding:14px 18px;flex-wrap:wrap}.public-nav-links{order:3;width:100%;justify-content:center;gap:18px;padding:8px 0}.public-nav-links a{font-size:12px}.public-nav-actions .public-btn{padding:9px 12px;font-size:12px}.public-brand{font-size:12px}.public-brand-mark{width:36px;height:36px}.public-hero-inner{padding:48px 20px 55px;gap:20px}.public-hero-copy{font-size:15px}.public-visual{min-height:270px}.public-visual-card{padding:18px}.public-float-one{left:0;bottom:5px}.public-float-two{right:0;top:5px}.public-section{padding:55px 20px}.public-feature-grid,.public-steps{grid-template-columns:1fr}.public-auth{padding:55px 18px}.public-home .auth-forms{grid-template-columns:1fr}.public-home .auth-card{padding:20px}.public-auth-heading h2{font-size:28px}.public-access h2{font-size:26px}}
        `}</style>

        <header className="public-nav">
          <a className="public-brand" href="#home" aria-label="Grade and Report Card Manager home">
            <span className="public-brand-mark">G</span>
            <span>GRADE &amp; REPORT CARD<small>MANAGEMENT SYSTEM</small></span>
          </a>
          <nav className="public-nav-links" aria-label="Main navigation">
            <a href="#home">Home</a>
            <a href="#about">About</a>
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
          </nav>
          <div className="public-nav-actions">
            <a className="public-btn public-btn-outline" href="#account-access">Login</a>
            <a className="public-btn public-btn-primary" href="#account-access">Get Started</a>
          </div>
        </header>

        <section className="public-hero" id="home">
          <div className="public-hero-inner">
            <div>
              <span className="public-eyebrow">LEARN · GROW · ACHIEVE</span>
              <h1>Every achievement has a story.</h1>
              <p className="public-hero-copy">A smarter way to manage student grades, monitor academic performance, and prepare clear report cards — all in one organized platform.</p>
              <div className="public-hero-actions">
                <a className="public-btn public-btn-primary" href="#account-access">Get Started <span aria-hidden="true">→</span></a>
                <a className="public-btn public-btn-outline" href="#features">Explore Features</a>
              </div>
              <div className="public-hero-note"><span>Simple to use</span><span>Organized records</span><span>Teacher &amp; student access</span></div>
            </div>
            <div className="public-visual" aria-label="Illustration of an academic performance dashboard">
              <div className="public-visual-card">
                <div className="public-visual-top"><span className="public-visual-title">Academic Overview</span><span className="public-pill">Performance</span></div>
                <div className="public-score-row">
                  <div className="public-score"><strong>85%</strong><small>Average score</small></div>
                  <div className="public-score"><strong>12</strong><small>Subjects</small></div>
                  <div className="public-score"><strong>24</strong><small>Students</small></div>
                </div>
                <strong style={{color:'#315342',fontSize:14}}>Subject performance</strong>
                <div className="public-bars">
                  <div className="public-bar-line"><span>Mathematics</span><div className="public-bar-track"><i style={{width:'88%'}} /></div><b>88%</b></div>
                  <div className="public-bar-line"><span>Science</span><div className="public-bar-track"><i style={{width:'76%'}} /></div><b>76%</b></div>
                  <div className="public-bar-line"><span>English</span><div className="public-bar-track"><i style={{width:'92%'}} /></div><b>92%</b></div>
                  <div className="public-bar-line"><span>History</span><div className="public-bar-track"><i style={{width:'81%'}} /></div><b>81%</b></div>
                </div>
              </div>
              <div className="public-float public-float-one">✓ Grades organized</div>
              <div className="public-float public-float-two">▤ Report cards</div>
            </div>
          </div>
        </section>

        <section className="public-section" id="about">
          <div className="public-about">
            <div className="public-about-mark" aria-hidden="true">G</div>
            <div>
              <span className="public-eyebrow">ABOUT THE PLATFORM</span>
              <h2>A better way to manage academic records.</h2>
              <p>Grade and Report Card Manager is a digital platform designed to make academic administration easier, more organized, and more accessible. It brings student records, grade management, performance monitoring, and report generation together in one place.</p>
              <p>Teachers can manage class results while students can securely access their own grades and academic reports.</p>
              <a className="public-btn public-btn-primary" href="#account-access">Access the platform →</a>
            </div>
          </div>
        </section>

        <section className="public-section" id="features" style={{background:'#f8faf9',maxWidth:'none'}}>
          <div style={{maxWidth:1200,margin:'auto'}}>
            <div className="public-section-heading">
              <span className="public-eyebrow">WHAT YOU CAN DO</span>
              <h2>Everything you need to follow academic progress</h2>
              <p>Useful tools that help keep academic information clear, consistent, and easy to manage.</p>
            </div>
            <div className="public-feature-grid">
              <article className="public-feature"><span className="public-feature-icon">♙</span><h3>Student Management</h3><p>Keep student information and academic records organized in one place.</p></article>
              <article className="public-feature"><span className="public-feature-icon">✓</span><h3>Grade Management</h3><p>Enter, update, review, and manage student marks by subject and term.</p></article>
              <article className="public-feature"><span className="public-feature-icon">▥</span><h3>Performance Analytics</h3><p>Monitor averages and review academic performance across subjects.</p></article>
              <article className="public-feature"><span className="public-feature-icon">▤</span><h3>Report Cards</h3><p>Prepare clear academic reports that can be viewed, printed, or downloaded.</p></article>
            </div>
          </div>
        </section>

        <section className="public-how" id="how-it-works">
          <div className="public-section">
            <div className="public-section-heading">
              <span className="public-eyebrow">GETTING STARTED</span>
              <h2>How the platform works</h2>
              <p>Follow a few simple steps to access and manage academic information.</p>
            </div>
            <div className="public-steps">
              <article className="public-step"><span className="public-step-number">STEP 01</span><h3>Create an account</h3><p>Register and select the account role that applies to you.</p></article>
              <article className="public-step"><span className="public-step-number">STEP 02</span><h3>Manage academic records</h3><p>Teachers record student marks and organize subjects and terms.</p></article>
              <article className="public-step"><span className="public-step-number">STEP 03</span><h3>Track performance</h3><p>Review grades, averages, and academic progress over time.</p></article>
              <article className="public-step"><span className="public-step-number">STEP 04</span><h3>View report cards</h3><p>Access academic reports and print or download report cards.</p></article>
            </div>
          </div>
        </section>

        <section className="public-access">
          <h2>Your academic records, clearly organized.</h2>
          <p>Sign in to continue to your dashboard, or create an account to start using Grade and Report Card Manager.</p>
          <a className="public-btn" href="#account-access">Login or Register <span aria-hidden="true">→</span></a>
        </section>

        <section className="public-auth" id="account-access">
          <div className="public-auth-heading">
            <span className="public-eyebrow">ACCOUNT ACCESS</span>
            <h2>Welcome to your gradebook</h2>
            <p>Sign in to your account or register to get started. Choose the correct role for your account.</p>
          </div>
          {authNotice && <div className="alert success auth-notice">{authNotice}</div>}
          <div className="auth-forms">
            <form className="auth-card" onSubmit={submitLogin}>
              <div className="auth-card-heading"><span className="auth-icon">↪</span><div><h3>Login</h3><p>Access your academic dashboard</p></div></div>
              <RoleChoice label="Sign in as" value={loginForm.role} onChange={(role) => setLoginForm({ ...loginForm, role })} />
              <label className="field-label">Email address<input autoComplete="email" type="email" required placeholder="you@gmail.com" value={loginForm.email} onChange={(event) => setLoginForm({ ...loginForm, email: event.target.value })} /></label>
              <label className="field-label">Password<input autoComplete="current-password" type="password" required placeholder="Enter your password" value={loginForm.password} onChange={(event) => setLoginForm({ ...loginForm, password: event.target.value })} /></label>
              {authError && <div className="alert error">{authError}</div>}
              <button className="button primary wide">Login <span>→</span></button>
              <p className="auth-footnote">Your role must match the account you registered.</p>
            </form>

            <form className="auth-card register-card" onSubmit={submitRegistration}>
              <div className="auth-card-heading"><span className="auth-icon green">＋</span><div><h3>Create an account</h3><p>Register for platform access</p></div></div>
              <RoleChoice label="Create account as" value={registerForm.role} onChange={(role) => setRegisterForm({ ...registerForm, role })} />
              <label className="field-label">Full name<input autoComplete="name" required placeholder="Your full name" value={registerForm.name} onChange={(event) => setRegisterForm({ ...registerForm, name: event.target.value })} /></label>
              <label className="field-label">Email address<input autoComplete="email" type="email" required placeholder="you@gmail.com" value={registerForm.email} onChange={(event) => setRegisterForm({ ...registerForm, email: event.target.value })} /></label>
              <div className="auth-password-row">
                <label className="field-label">Password<input autoComplete="new-password" type="password" minLength="8" required placeholder="At least 8 characters" value={registerForm.password} onChange={(event) => setRegisterForm({ ...registerForm, password: event.target.value })} /></label>
                <label className="field-label">Confirm password<input autoComplete="new-password" type="password" minLength="8" required placeholder="Repeat password" value={registerForm.confirmPassword} onChange={(event) => setRegisterForm({ ...registerForm, confirmPassword: event.target.value })} /></label>
              </div>
              {registerError && <div className="alert error">{registerError}</div>}
              <button className="button success-button wide">Create account <span>→</span></button>
              <p className="auth-footnote">Use the same role when you sign in.</p>
            </form>
          </div>
          <p className="auth-copyright">Grade &amp; Report Card Manager · Academic records made easier</p>
        </section>

        <footer className="public-footer">
          <div className="public-footer-inner">
            <span>© {new Date().getFullYear()} Grade &amp; Report Card Manager. All rights reserved.</span>
            <span>Learn · Grow · Achieve</span>
          </div>
        </footer>
      </main>
    );
  }

  const teacher = user.role === 'teacher';
  const titles = {
    dashboard: 'Dashboard',
    students: 'Students',
    subjects: 'Subjects',
    grades: teacher ? 'Grades' : 'My Grades',
    'create-grade': 'Add New Grade',
    analytics: 'Analytics',
    'report-cards': 'Report Cards',
    claims: teacher ? 'Grade Claims' : 'My Grade Claims',
    'new-claim': 'Claim a Grade',
    'student-report': 'Student Report Card',
    'my-report': 'My Report Card',
    'grade-detail': 'Grade Details',
    settings: 'Settings'
  };
  const heading = titles[page] || 'Dashboard';
  const reportOwner = teacher ? reportStudent : user;
  const displayedReportGrades = reportGrades;
  const reportIsVisible = (teacher && page === 'student-report') || (!teacher && page === 'my-report');
  const dashboardGrades = grades.slice(0, 5);
  const availableTerms = [...new Set([...grades.map((grade) => grade.term), 'Term 1', 'Term 2', 'Term 3'])];
  const pendingClaimIds = new Set(gradeClaims.filter((claim) => claim.status === 'pending').map((claim) => String(claim.grade?._id || claim.grade)));

  const openReportForSelected = () => {
    const selected = students.find((student) => student._id === reportStudent?._id);
    if (selected) openStudentReport(selected, reportTerm);
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setPage('dashboard')}>
          <span className="brand-symbol">G</span><span className="brand-copy">Grade &amp; Report Card<small>MANAGEMENT SYSTEM</small></span>
        </button>
        <span className="sidebar-label">MAIN MENU</span>
        <nav className="side-nav">
          <button className={`nav-item ${page === 'dashboard' ? 'active' : ''}`} onClick={() => setPage('dashboard')}><span className="nav-icon">⌂</span>Dashboard</button>
          {teacher ? <>
            <button className={`nav-item ${page === 'students' ? 'active' : ''}`} onClick={() => setPage('students')}><span className="nav-icon">♙</span>Students</button>
            <button className={`nav-item ${page === 'subjects' ? 'active' : ''}`} onClick={() => setPage('subjects')}><span className="nav-icon">▤</span>Subjects</button>
            <button className={`nav-item ${page === 'grades' || page === 'create-grade' || page === 'grade-detail' ? 'active' : ''}`} onClick={() => setPage('grades')}><span className="nav-icon">✓</span>Grades</button>
            <button className={`nav-item ${page === 'analytics' ? 'active' : ''}`} onClick={() => setPage('analytics')}><span className="nav-icon">▥</span>Analytics</button>
            <button className={`nav-item ${page === 'claims' ? 'active' : ''}`} onClick={() => setPage('claims')}><span className="nav-icon">⚑</span>Grade Claims</button>
            <button className={`nav-item ${page === 'report-cards' || page === 'student-report' ? 'active' : ''}`} onClick={() => setPage('report-cards')}><span className="nav-icon">▣</span>Report Cards</button>
          </> : <>
            <button className={`nav-item ${page === 'grades' ? 'active' : ''}`} onClick={() => setPage('grades')}><span className="nav-icon">✓</span>My Grades</button>
            <button className={`nav-item ${page === 'claims' || page === 'new-claim' ? 'active' : ''}`} onClick={() => setPage('claims')}><span className="nav-icon">⚑</span>Grade Claims</button>
            <button className={`nav-item ${page === 'my-report' ? 'active' : ''}`} onClick={openOwnReport}><span className="nav-icon">▣</span>Report Card</button>
          </>}
        </nav>
        <div className="sidebar-bottom">
          <span className="sidebar-label">ACCOUNT</span>
          <button className={`nav-item ${page === 'settings' ? 'active' : ''}`} onClick={() => setPage('settings')}><span className="nav-icon">⚙</span>Settings</button>
          <button className="nav-item logout" onClick={logout}><span className="nav-icon">↪</span>Logout</button>
          <div className="sidebar-profile"><span className="avatar">{user.name?.charAt(0).toUpperCase()}</span><span className="profile-copy"><strong>{user.name}</strong><small>{user.role}</small></span><span className="profile-menu">⌄</span></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><b>/</b><strong>{heading}</strong></div>
          <div className="topbar-right"><span className="topbar-date">{new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span><span className="topbar-avatar">{user.name?.charAt(0).toUpperCase()}</span><span className="welcome-user">Welcome, <strong>{user.name.split(' ')[0]}</strong><small>{user.role}</small></span><span className="profile-menu">⌄</span></div>
        </header>

        <section className="content">
          <div className="page-heading">
            <div><p className="eyebrow">{teacher ? 'TEACHER WORKSPACE' : 'STUDENT WORKSPACE'}</p><h1>{page === 'dashboard' ? `Welcome back, ${user.name.split(' ')[0]}!` : heading}</h1><p className="muted">{page === 'dashboard' ? (teacher ? 'Here is what is happening in your class today.' : 'Here is your latest academic progress.') : page === 'report-cards' ? 'Select a student to prepare their academic report.' : page === 'claims' ? (teacher ? 'Review student requests to recheck a grade.' : 'Track the grade review requests you have sent.') : page === 'new-claim' ? 'Tell the teacher why this grade should be reviewed.' : 'Manage and review academic progress.'}</p></div>
            {teacher && page === 'grades' && <button className="button primary" onClick={() => setPage('create-grade')}><span className="button-plus">＋</span>Add New Grade</button>}
            {(page === 'student-report' || page === 'my-report') && <button className="button primary" onClick={() => window.print()}>▣ &nbsp; Print Report Card</button>}
          </div>
          {error && <div className="alert error page-alert">{error}<button onClick={() => setError('')} aria-label="Dismiss error">×</button></div>}
          {notice && <div className="alert success page-alert">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notice">×</button></div>}

          {page === 'dashboard' && teacher && <>
            <div className="stats-grid">
              <article className="stat-card blue"><span className="stat-icon">♙</span><div><span>Total Students</span><strong>{overview.totalStudents}</strong><small>Registered learners</small></div><span className="stat-decoration">♙</span></article>
              <article className="stat-card green"><span className="stat-icon">▤</span><div><span>Total Subjects</span><strong>{overview.totalSubjects}</strong><small>Active subjects</small></div><span className="stat-decoration">▤</span></article>
              <article className="stat-card orange"><span className="stat-icon">✓</span><div><span>Total Grades</span><strong>{overview.totalGrades}</strong><small>Records entered</small></div><span className="stat-decoration">✓</span></article>
              <article className="stat-card purple"><span className="stat-icon">▥</span><div><span>Class Average</span><strong>{overview.classAverage === null ? '—' : `${overview.classAverage}%`}</strong><small>Across all grades</small></div><span className="stat-decoration">▥</span></article>
            </div>
            <div className="dashboard-grid">
              <section className="panel recent-panel">
                <div className="panel-heading"><div><h2>Recent Grades</h2><p className="muted">Latest grade records from your class</p></div><button className="link-button" onClick={() => setPage('grades')}>View all grades →</button></div>
                {loading ? <div className="empty-state">Loading grades…</div> : <GradeTable grades={dashboardGrades} role="teacher" onView={openGrade} onEdit={beginGradeEdit} onDelete={deleteGrade} />}
              </section>
              <section className="panel quick-panel">
                <div className="panel-heading"><div><h2>Quick Actions</h2><p className="muted">Common tasks</p></div></div>
                <button className="quick-action blue-action" onClick={() => setPage('create-grade')}><span>＋</span><span><strong>Add Grade</strong><small>Enter a student's marks</small></span><b>→</b></button>
                <button className="quick-action green-action" onClick={() => setPage('analytics')}><span>▥</span><span><strong>View Analytics</strong><small>Explore class performance</small></span><b>→</b></button>
                <button className="quick-action purple-action" onClick={() => setPage('report-cards')}><span>▣</span><span><strong>Generate Report Card</strong><small>Prepare a student report</small></span><b>→</b></button>
                <button className="quick-action orange-action" onClick={() => setPage('students')}><span>♙</span><span><strong>View Students</strong><small>Browse student records</small></span><b>→</b></button>
              </section>
            </div>
            <div className="note-stats-grid">
              <article className="note-stat blue-note"><strong>{overview.totalGrades}</strong><span>Total Grades</span></article>
              <article className="note-stat green-note"><strong>{overview.classAverage === null ? '—' : `${overview.classAverage}%`}</strong><span>General Average</span></article>
              <article className="note-stat amber-note"><strong>{overview.latestGrade?.score ?? '—'}{overview.latestGrade ? '%' : ''}</strong><span>Latest Grade{overview.latestGrade?.student?.name ? ` · ${overview.latestGrade.student.name}` : ''}</span></article>
              <article className="note-stat purple-note"><strong>{overview.bestGrade?.score ?? '—'}{overview.bestGrade ? '%' : ''}</strong><span>Best Grade{overview.bestGrade?.student?.name ? ` · ${overview.bestGrade.student.name}` : ''}</span></article>
            </div>
            <div className="dashboard-charts">
              <section className="panel chart-panel">
                <div className="panel-heading"><div><h2>Average per Subject</h2><p className="muted">Class average across all recorded grades</p></div></div>
                {classAverages.length === 0 ? <div className="empty-state">Subject averages will appear when grades are added.</div> : <div className="subject-chart" role="img" aria-label="Bar chart of class average by subject">{classAverages.map((item) => <div className="subject-bar-column" key={item.subjectId}><span className="bar-value">{item.average}%</span><div className="subject-bar-track"><span style={{ height: `${item.average}%` }} /></div><strong title={item.subject}>{item.subject}</strong></div>)}</div>}
              </section>
              <section className="panel chart-panel">
                <div className="panel-heading"><div><h2>Grades Trend</h2><p className="muted">Recent student scores over time</p></div></div>
                <TrendChart grades={grades} average={overview.classAverage} />
              </section>
            </div>
          </>}

          {page === 'dashboard' && !teacher && <>
            <div className="stats-grid student-stats">
              <article className="stat-card blue"><span className="stat-icon">✓</span><div><span>My Grades</span><strong>{pagination.total}</strong><small>Recorded results</small></div><span className="stat-decoration">✓</span></article>
              <article className="stat-card green"><span className="stat-icon">▤</span><div><span>Subjects</span><strong>{new Set(reportGrades.map((grade) => grade.subject._id)).size}</strong><small>With grades recorded</small></div><span className="stat-decoration">▤</span></article>
              <article className="stat-card purple"><span className="stat-icon">▥</span><div><span>Overall Average</span><strong>{average === null ? '—' : `${average}%`}</strong><small>Across your grades</small></div><span className="stat-decoration">▥</span></article>
            </div>
            <section className="panel recent-panel">
              <div className="panel-heading"><div><h2>My Recent Grades</h2><p className="muted">Your latest academic results</p></div><button className="link-button" onClick={() => setPage('grades')}>View all grades →</button></div>
              {loading ? <div className="empty-state">Loading grades…</div> : <GradeTable grades={dashboardGrades} role="student" onView={openGrade} onClaim={openGradeClaim} pendingClaimIds={pendingClaimIds} />}
            </section>
          </>}

          {page === 'students' && teacher && <section className="panel table-panel">
            <div className="panel-heading"><div><h2>Student Records</h2><p className="muted">{students.length} registered students</p></div><button className="button secondary" onClick={() => setPage('report-cards')}>▣ &nbsp; Report Cards</button></div>
            {loading ? <div className="empty-state">Loading students…</div> : students.length === 0 ? <div className="empty-state"><strong>No students yet</strong><span>Student accounts will appear here after registration.</span></div> : <div className="table-scroll"><table><thead><tr><th>STUDENT</th><th>EMAIL ADDRESS</th><th>STUDENT ID</th><th>ACTION</th></tr></thead><tbody>{students.map((student) => <tr key={student._id}><td><div className="student-cell"><span className="avatar tiny">{student.name.charAt(0).toUpperCase()}</span><strong>{student.name}</strong></div></td><td>{student.email}</td><td className="id-cell">{student._id.slice(-8).toUpperCase()}</td><td><button className="button table-button" onClick={() => openStudentReport(student)}>View Report</button></td></tr>)}</tbody></table></div>}
          </section>}

          {page === 'subjects' && teacher && <div className="two-column-layout">
            <section className="panel form-panel"><div className="panel-heading"><div><h2>Add Subject</h2><p className="muted">Add a subject to the gradebook</p></div><span className="form-panel-icon">＋</span></div><form className="stack-form" onSubmit={submitSubject}><label className="field-label">Subject name<input required placeholder="e.g. Mathematics" value={subjectName} onChange={(event) => setSubjectName(event.target.value)} /></label><button className="button primary">Save Subject</button></form></section>
            <section className="panel table-panel"><div className="panel-heading"><div><h2>All Subjects</h2><p className="muted">{subjects.length} active subjects</p></div></div>{subjects.length === 0 ? <div className="empty-state">No subjects have been added.</div> : <div className="subject-list">{subjects.map((subject, index) => <div className="subject-row" key={subject._id}><span className={`subject-symbol subject-color-${index % 4}`}>▤</span><span><strong>{subject.name}</strong><small>Subject</small></span><span className="subject-arrow">›</span></div>)}</div>}</section>
          </div>}

          {page === 'grades' && <section className="panel table-panel">
            <div className="panel-heading"><div><h2>{teacher ? 'All Grade Records' : 'My Grades'}</h2><p className="muted">{pagination.total} records · page {pagination.page}</p></div>
              {!teacher && <div className="filter-row"><select aria-label="Filter by subject" value={subjectFilter} onChange={(event) => { setSubjectFilter(event.target.value); setPagination((current) => ({ ...current, page: 1 })); }}><option value="">All subjects</option>{subjects.map((subject) => <option key={subject._id} value={subject._id}>{subject.name}</option>)}</select><select aria-label="Filter by term" value={termFilter} onChange={(event) => { setTermFilter(event.target.value); setPagination((current) => ({ ...current, page: 1 })); }}><option value="">All terms</option>{availableTerms.map((term) => <option key={term}>{term}</option>)}</select></div>}
            </div>
            {loading ? <div className="empty-state">Loading grades…</div> : <GradeTable grades={visibleGrades} role={user.role} onView={openGrade} onEdit={beginGradeEdit} onDelete={deleteGrade} onClaim={openGradeClaim} pendingClaimIds={pendingClaimIds} />}
            {pagination.total > pagination.limit && <div className="pagination"><button className="button secondary" disabled={pagination.page <= 1} onClick={() => setPagination({ ...pagination, page: pagination.page - 1 })}>Previous</button><span>Page {pagination.page} of {Math.ceil(pagination.total / pagination.limit)}</span><button className="button secondary" disabled={pagination.page >= Math.ceil(pagination.total / pagination.limit)} onClick={() => setPagination({ ...pagination, page: pagination.page + 1 })}>Next</button></div>}
          </section>}

          {page === 'new-claim' && !teacher && claimGrade && <section className="panel claim-form-panel">
            <button className="text-button back-button" onClick={() => setPage('grades')}>← Back to my grades</button>
            <div className="panel-heading"><div><h2>Request a Grade Review</h2><p className="muted">Your teacher will review this request and approve or reject it.</p></div></div>
            <div className="claim-grade-summary"><span><small>SUBJECT</small><strong>{claimGrade.subject.name}</strong></span><span><small>TERM</small><strong>{claimGrade.term}</strong></span><span><small>SCORE</small><strong>{claimGrade.score}%</strong></span></div>
            <form className="stack-form" onSubmit={submitGradeClaim}>
              <label className="field-label">Why should this grade be reviewed?<textarea required minLength="10" maxLength="1000" rows="5" value={claimReason} onChange={(event) => setClaimReason(event.target.value)} placeholder="Explain what you believe is incorrect and include relevant details." /></label>
              <small className="field-hint">{claimReason.length}/1000 characters · Approval records the review decision but does not automatically change your grade.</small>
              <div className="grade-entry-actions"><button className="button primary">Send Claim to Teacher</button><button type="button" className="button secondary" onClick={() => setPage('grades')}>Cancel</button></div>
            </form>
          </section>}

          {page === 'claims' && <section className="panel table-panel claims-panel">
            <div className="panel-heading"><div><h2>{teacher ? 'Student Grade Claims' : 'My Grade Claims'}</h2><p className="muted">{teacher ? `${gradeClaims.filter((claim) => claim.status === 'pending').length} pending requests` : `${gradeClaims.length} requests submitted`}</p></div><button className="button secondary" onClick={loadClaims} disabled={claimsLoading}>↻ &nbsp; Refresh</button></div>
            {claimsLoading ? <div className="empty-state">Loading grade claims…</div> : gradeClaims.length === 0
              ? <div className="empty-state">{teacher ? 'No grade claims have been submitted.' : 'You have not submitted any grade claims yet. Start from My Grades to request a review.'}</div>
              : <div className="table-scroll"><table><thead><tr>{teacher && <th>STUDENT</th>}<th>SUBJECT</th><th>TERM</th><th>SCORE</th><th>REASON</th><th>SUBMITTED</th><th>STATUS</th><th>REVIEWED</th>{teacher && <th>DECISION</th>}</tr></thead><tbody>
                {gradeClaims.map((claim) => <tr key={claim._id}>
                  {teacher && <td><div className="student-cell"><span className="avatar tiny">{claim.student?.name?.charAt(0).toUpperCase() || '?'}</span><span>{claim.student?.name || 'Unknown student'}<small>{claim.student?.email || ''}</small></span></div></td>}
                  <td><strong>{claim.grade?.subject?.name || 'Grade unavailable'}</strong></td>
                  <td>{claim.grade?.term || '—'}</td>
                  <td>{claim.grade ? `${claim.grade.score}%` : '—'}</td>
                  <td className="claim-reason-cell">{claim.reason}</td>
                  <td>{new Date(claim.createdAt).toLocaleDateString()}</td>
                  <td><span className={`status-badge ${claim.status}`}>{claim.status}</span></td>
                  <td>{claim.reviewedAt ? new Date(claim.reviewedAt).toLocaleDateString() : '—'}</td>
                  {teacher && <td className="claim-actions">{claim.status === 'pending' ? <>{claim.grade && <button className="button secondary" onClick={() => beginGradeEdit({ ...claim.grade, student: claim.student }, 'claims')}>Correct Grade</button>}<button className="button success-button" onClick={() => reviewGradeClaim(claim, 'approved')}>Approve</button><button className="button danger" onClick={() => reviewGradeClaim(claim, 'rejected')}>Reject</button></> : '—'}</td>}
                </tr>)}
              </tbody></table></div>}
          </section>}

          {page === 'create-grade' && teacher && <section className="panel grade-entry-panel">
            <div className="form-page-heading"><span className="form-page-icon">✎</span><div><p className="eyebrow">GRADE MANAGEMENT</p><h2>Add New Grade</h2><p className="muted">Enter a student's marks for a subject and term.</p></div></div>
            <form className="grade-entry-form" onSubmit={submitGrade}>
              <label className="field-label">Student <i>*</i><select required value={gradeForm.studentId} onChange={(event) => setGradeForm({ ...gradeForm, studentId: event.target.value })}><option value="">Select a student</option>{students.map((student) => <option key={student._id} value={student._id}>{student.name} · {student.email}</option>)}</select></label>
              <label className="field-label">Subject <i>*</i><select required value={gradeForm.subjectId} onChange={(event) => setGradeForm({ ...gradeForm, subjectId: event.target.value })}><option value="">Select a subject</option>{subjects.map((subject) => <option key={subject._id} value={subject._id}>{subject.name}</option>)}</select></label>
              <label className="field-label">Term <i>*</i><select required value={gradeForm.term} onChange={(event) => setGradeForm({ ...gradeForm, term: event.target.value })}><option>Term 1</option><option>Term 2</option><option>Term 3</option></select></label>
              <label className="field-label">Score <i>*</i><input type="number" min="0" max="100" step="0.1" required placeholder="Enter score" value={gradeForm.score} onChange={(event) => setGradeForm({ ...gradeForm, score: event.target.value })} /><small className="field-hint">Enter a score between 0 and 100.</small></label>
              <div className="grade-entry-actions"><button className="button primary">▣ &nbsp; Save Grade</button><button type="button" className="button secondary" onClick={() => setGradeForm(blankGrade)}>↻ &nbsp; Reset</button><button type="button" className="text-button" onClick={() => setPage('grades')}>Cancel</button></div>
            </form>
          </section>}

          {page === 'analytics' && teacher && <div className="analytics-page">
            <div className="analytics-summary"><div className="analytics-summary-icon">▥</div><div><span>Overall class average</span><strong>{overview.classAverage === null ? '—' : `${overview.classAverage}%`}</strong><small>Calculated from {overview.totalGrades} grade records</small></div></div>
            <section className="panel table-panel"><div className="panel-heading"><div><h2>Class Average by Subject</h2><p className="muted">Average score and total marks recorded for each subject.</p></div></div>{classAverages.length === 0 ? <div className="empty-state">Add grades to see class analytics.</div> : <div className="table-scroll"><table><thead><tr><th>SUBJECT</th><th>CLASS AVERAGE</th><th>GRADE RECORDS</th><th>PERFORMANCE</th></tr></thead><tbody>{classAverages.map((item) => <tr key={item.subjectId}><td><strong>{item.subject}</strong></td><td><strong>{item.average}%</strong></td><td>{item.count}</td><td><div className="average-bar"><span style={{ width: `${item.average}%` }} /></div></td></tr>)}</tbody></table></div>}</section>
          </div>}

          {page === 'report-cards' && teacher && <section className="panel report-select-panel">
            <div className="report-select-icon">▣</div><p className="eyebrow">STUDENT REPORTS</p><h2>Generate a Report Card</h2><p className="muted">Choose a student to view and print their complete academic report.</p>
            <label className="field-label">Select student<select value={reportStudent?._id || ''} onChange={(event) => setReportStudent(students.find((student) => student._id === event.target.value) || null)}><option value="">Choose a student</option>{students.map((student) => <option key={student._id} value={student._id}>{student.name} · {student.email}</option>)}</select></label>
            <label className="field-label">Term<select value={reportTerm} onChange={(event) => setReportTerm(event.target.value)}><option>Term 1</option><option>Term 2</option><option>Term 3</option><option>All terms</option></select></label>
            <button className="button primary" disabled={!reportStudent} onClick={openReportForSelected}>▣ &nbsp; Generate Report Card</button>
          </section>}

          {page === 'student-report' && teacher && <ReportCard loading={loading} student={reportStudent} grades={displayedReportGrades} average={average} selectedTerm={reportTerm} onPrint={() => window.print()} />}
          {page === 'my-report' && !teacher && <ReportCard loading={loading} student={user} grades={displayedReportGrades} average={average} selectedTerm={reportTerm} onPrint={() => window.print()} />}

          {page === 'grade-detail' && selectedGrade && <section className="panel detail-panel">
            <button className="text-button back-button" onClick={() => setPage(gradeDetailReturnPage)}>← Back to {gradeDetailReturnPage === 'claims' ? 'claims' : 'grades'}</button>
            <div className="detail-score">{selectedGrade.score}<span> / 100</span></div><div className="score-track"><span style={{ width: `${selectedGrade.score}%` }} /></div>
            <div className="detail-grid"><div><small>STUDENT</small><strong>{selectedGrade.student.name}</strong></div><div><small>SUBJECT</small><strong>{selectedGrade.subject.name}</strong></div><div><small>TERM</small><strong>{selectedGrade.term}</strong></div></div>
            {teacher && <form className="edit-grade-form" onSubmit={saveGradeEdit}><label className="field-label">Update score<input type="number" min="0" max="100" step="0.1" required value={gradeEditForm.score} onChange={(event) => setGradeEditForm({ ...gradeEditForm, score: event.target.value })} /></label><label className="field-label">Update term<select value={gradeEditForm.term || selectedGrade.term} onChange={(event) => setGradeEditForm({ ...gradeEditForm, term: event.target.value })}><option>Term 1</option><option>Term 2</option><option>Term 3</option></select></label><div className="grade-entry-actions"><button className="button primary">Save Changes</button>{gradeDetailReturnPage !== 'claims' && <button type="button" className="button danger" onClick={() => deleteGrade(selectedGrade)}>Delete Grade</button>}</div></form>}
          </section>}

          {page === 'settings' && <section className="panel settings-panel"><div className="panel-heading"><div><h2>Account Settings</h2><p className="muted">Your profile and account access.</p></div></div><div className="settings-profile"><span className="settings-avatar">{user.name?.charAt(0).toUpperCase()}</span><div><strong>{user.name}</strong><span>{user.email}</span></div><span className="role-tag">{user.role}</span></div><div className="settings-row"><span>Account role</span><strong>{user.role === 'teacher' ? 'Teacher — can manage grades and student reports' : 'Student — can view personal grades and reports'}</strong></div><div className="settings-row"><span>Sign-in security</span><strong>Password protected · JWT access token</strong></div><button className="button secondary settings-logout" onClick={logout}>Sign out of Gradebook</button></section>}
        </section>
      </main>
    </div>
  );
}

function ReportCard({ loading, student, grades, average, selectedTerm, onPrint }) {
  const selectedGrades = selectedTerm === 'All terms' ? grades : grades.filter((grade) => grade.term === selectedTerm);
  const includeTermColumn = selectedTerm === 'All terms';
  const [downloadError, setDownloadError] = useState('');
  const [pdfTools, setPdfTools] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([import('jspdf'), import('jspdf-autotable')])
      .then(([{ jsPDF }, { default: autoTable }]) => {
        if (active) setPdfTools({ jsPDF, autoTable });
      })
      .catch((error) => {
        if (active) setDownloadError(error instanceof Error ? `PDF download unavailable: ${error.message}` : 'PDF download is unavailable. Please try printing the report instead.');
      });
    return () => { active = false; };
  }, []);

  const downloadPDF = () => {
    setDownloadError('');
    try {
      if (!pdfTools) throw new Error('PDF tools are still loading. Please try again.');
      const { jsPDF, autoTable } = pdfTools;
      const pdf = new jsPDF();
    const pageWidth = pdf.internal.pageSize.getWidth();
    const margin = 18;
    const studentId = student?._id?.slice(-8).toUpperCase() || student?.id?.slice(-8).toUpperCase() || '—';
    const averageText = average === null ? '—' : `${average}%`;
    const comment = average === null
      ? 'Keep working hard and your progress will appear here.'
      : average >= 85
        ? 'Excellent work. Keep up the great progress!'
        : average >= 60
          ? 'Good effort. Keep practicing and growing!'
          : 'Continue practicing. Your teachers are here to help.';
    const columns = includeTermColumn
      ? ['SUBJECT', 'TERM', 'MARKS', 'REMARKS']
      : ['SUBJECT', 'MARKS', 'REMARKS'];
    const rows = selectedGrades.map((grade) => includeTermColumn
      ? [grade.subject.name, grade.term, String(grade.score), grade.score >= 85 ? 'Excellent' : grade.score >= 60 ? 'Good' : 'Needs support']
      : [grade.subject.name, String(grade.score), grade.score >= 85 ? 'Excellent' : grade.score >= 60 ? 'Good' : 'Needs support']);
    const averageRow = includeTermColumn
      ? [{ content: 'Average', colSpan: 2 }, { content: averageText, colSpan: 2 }]
      : [{ content: 'Average' }, { content: averageText, colSpan: 2 }];

    pdf.setProperties({ title: `${student?.name || 'Student'} Report Card`, subject: `${selectedTerm} academic report` });
    pdf.setDrawColor(36, 76, 154);
    pdf.setLineWidth(0.7);
    pdf.roundedRect(12, 12, pageWidth - 24, 273, 2, 2);
    pdf.setDrawColor(213, 154, 44);
    pdf.setFillColor(255, 250, 240);
    pdf.circle(28, 29, 8, 'FD');
    pdf.setDrawColor(30, 90, 180);
    pdf.setLineWidth(0.6);
    pdf.line(22, 27, 28, 30);
    pdf.line(28, 30, 34, 27);
    pdf.line(22, 27, 22, 32);
    pdf.line(34, 27, 34, 32);
    pdf.setTextColor(21, 43, 80);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(15);
    pdf.text('Rwanda Education School', pageWidth / 2, 29, { align: 'center' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(90, 105, 129);
    pdf.text('Academic Report Card', pageWidth / 2, 36, { align: 'center' });
    pdf.setDrawColor(23, 107, 232);
    pdf.setLineWidth(0.8);
    pdf.line(margin, 44, pageWidth - margin, 44);

    const metadata = [
      ['STUDENT NAME', student?.name || '—', margin, 55],
      ['TERM', selectedTerm, pageWidth / 2 + 3, 55],
      ['STUDENT ID', studentId, margin, 70],
      ['DATE', new Date().toLocaleDateString(), pageWidth / 2 + 3, 70],
      ['ACADEMIC YEAR', '2026 - 2027', margin, 85]
    ];
    metadata.forEach(([label, value, x, y]) => {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.setTextColor(98, 114, 140);
      pdf.text(label, x, y);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(38, 54, 80);
      pdf.text(String(value), x, y + 5, { maxWidth: pageWidth / 2 - margin - 8 });
    });

    autoTable(pdf, {
      startY: 99,
      head: [columns],
      body: rows,
      foot: [averageRow],
      margin: { left: margin, right: margin },
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 3, lineColor: [189, 200, 215], lineWidth: 0.2, textColor: [38, 54, 80] },
      headStyles: { fillColor: [237, 243, 253], textColor: [38, 61, 99], fontStyle: 'bold' },
      footStyles: { fillColor: [232, 240, 255], textColor: [24, 54, 100], fontStyle: 'bold' }
    });

    let commentY = pdf.lastAutoTable.finalY + 13;
    if (commentY > 264) {
      pdf.addPage();
      pdf.setDrawColor(36, 76, 154);
      pdf.setLineWidth(0.7);
      pdf.roundedRect(12, 12, pageWidth - 24, 273, 2, 2);
      commentY = 25;
    }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(43, 58, 83);
    pdf.text("Teacher's Comment", margin, commentY);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(105, 119, 140);
    pdf.text(comment, margin, commentY + 6, { maxWidth: 100 });
    const signatureX = pageWidth - margin - 48;
    pdf.addImage(teacherSignature, 'PNG', signatureX, commentY - 5, 48, 20);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(137, 149, 165);
    pdf.text('Authorized signature', signatureX + 24, commentY + 18, { align: 'center' });

      const safeStudentName = (student?.name || 'student').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'student';
      const safeTerm = selectedTerm.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
      pdf.save(`${safeStudentName}-report-card-${safeTerm}.pdf`);
    } catch (error) {
      setDownloadError(error instanceof Error ? `PDF download failed: ${error.message}` : 'PDF download failed. Please try printing the report instead.');
    }
  };

  return (
    <div className="report-layout">
      <div className="report-toolbar"><div className="report-toolbar-actions"><button className="button primary" onClick={onPrint}>▣ &nbsp; Print Report Card</button><button className="button secondary" onClick={downloadPDF} disabled={loading || !pdfTools || selectedGrades.length === 0}>⤓ &nbsp; {!pdfTools && !downloadError ? 'Preparing PDF…' : 'Download PDF'}</button></div></div>
      {downloadError && <p className="page-alert error" role="alert">{downloadError}</p>}
      <article className="report-document">
        <div className="report-school-heading"><span className="report-emblem"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 8.5c4.3-1.6 8.4-.8 12 2.2v14c-3.6-3-7.7-3.8-12-2.2zM28 8.5c-4.3-1.6-8.4-.8-12 2.2v14c3.6-3 7.7-3.8 12-2.2z" /><path d="M8 12c2 .1 3.9.7 5.5 1.8M8 16c2 .1 3.9.7 5.5 1.8M24 12c-2 .1-3.9.7-5.5 1.8M24 16c-2 .1-3.9.7-5.5 1.8" /></svg></span><div><h2>Rwanda Education School</h2><p>Academic Report Card</p></div></div>
        <div className="report-student-details"><div><span>STUDENT NAME</span><strong>{student?.name || '—'}</strong></div><div><span>TERM</span><strong>{selectedTerm}</strong></div><div><span>STUDENT ID</span><strong>{student?._id?.slice(-8).toUpperCase() || student?.id?.slice(-8).toUpperCase() || '—'}</strong></div><div><span>DATE</span><strong>{new Date().toLocaleDateString()}</strong></div><div><span>ACADEMIC YEAR</span><strong>2026 – 2027</strong></div></div>
        {loading ? <div className="empty-state">Loading report card…</div> : selectedGrades.length === 0 ? <div className="empty-state">No grades are available for this term.</div> : <div className="table-scroll report-table"><table><thead><tr><th>SUBJECT</th>{includeTermColumn && <th>TERM</th>}<th>MARKS</th><th>REMARKS</th></tr></thead><tbody>{selectedGrades.map((grade) => <tr key={grade._id}><td><strong>{grade.subject.name}</strong></td>{includeTermColumn && <td>{grade.term}</td>}<td><strong>{grade.score}</strong></td><td><span className={`status-badge ${grade.score >= 85 ? 'excellent' : grade.score >= 60 ? 'good' : 'needs-work'}`}>{grade.score >= 85 ? 'Excellent' : grade.score >= 60 ? 'Good' : 'Needs support'}</span></td></tr>)}</tbody><tfoot><tr><td colSpan={includeTermColumn ? 2 : 1}><strong>Average</strong></td><td colSpan="2"><strong>{average === null ? '—' : `${average}%`}</strong></td></tr></tfoot></table></div>}
        <div className="report-comment"><div><strong>Teacher's Comment</strong><p>{average === null ? 'Keep working hard and your progress will appear here.' : average >= 85 ? 'Excellent work. Keep up the great progress!' : average >= 60 ? 'Good effort. Keep practicing and growing!' : 'Continue practicing. Your teachers are here to help.'}</p></div><div className="signature"><img className="signature-image" src={teacherSignature} alt="Teacher signature" /><small>Authorized signature</small></div></div>
      </article>
    </div>
  );
}

export default App;
