import { useState, useEffect } from 'react';
import { 
  collection, 
  onSnapshot, 
  doc, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  serverTimestamp,
  query,
  orderBy
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { MusalaProject, MusalaWorker, MusalaTeam, MusalaTask, MusalaProgressReport, MusalaNotification } from '../types/musala';

export function useMusalaProjects() {
  const [projects, setProjects] = useState<MusalaProject[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const colRef = collection(db, 'musala_projects');
    const q = query(colRef, orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: MusalaProject[] = snapshot.docs.map(d => ({
          id: d.id,
          ...(d.data() as Omit<MusalaProject, 'id'>)
        }));
        setProjects(list);
        setLoading(false);
      },
      (error) => {
        onSnapshot(colRef, (snap) => {
          const list: MusalaProject[] = snap.docs.map(d => ({
            id: d.id,
            ...(d.data() as Omit<MusalaProject, 'id'>)
          }));
          setProjects(list);
          setLoading(false);
        }, (err) => {
          handleFirestoreError(err, OperationType.GET, 'musala_projects');
          setLoading(false);
        });
      }
    );
    return () => unsubscribe();
  }, []);

  const saveProject = async (project: MusalaProject) => {
    const docId = project.id || 'proj_' + Date.now();
    const docRef = doc(db, 'musala_projects', docId);
    await setDoc(docRef, {
      ...project,
      id: docId,
      updatedAt: serverTimestamp(),
      createdAt: project.createdAt || serverTimestamp()
    }, { merge: true });
    return docId;
  };

  const deleteProject = async (projectId: string) => {
    await deleteDoc(doc(db, 'musala_projects', projectId));
  };

  return { projects, loading, saveProject, deleteProject };
}

export function useMusalaWorkers() {
  const [workers, setWorkers] = useState<MusalaWorker[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const colRef = collection(db, 'musala_workers');
    const unsubscribe = onSnapshot(
      colRef,
      (snapshot) => {
        const list: MusalaWorker[] = snapshot.docs.map(d => ({
          id: d.id,
          ...(d.data() as Omit<MusalaWorker, 'id'>)
        }));
        setWorkers(list);
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'musala_workers');
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const saveWorker = async (worker: MusalaWorker) => {
    const docId = worker.id || 'w_' + Date.now();
    const docRef = doc(db, 'musala_workers', docId);
    await setDoc(docRef, {
      ...worker,
      id: docId,
      updatedAt: serverTimestamp(),
      createdAt: worker.createdAt || serverTimestamp()
    }, { merge: true });
    return docId;
  };

  const deleteWorker = async (workerId: string) => {
    await deleteDoc(doc(db, 'musala_workers', workerId));
  };

  return { workers, loading, saveWorker, deleteWorker };
}

export function useMusalaTeams() {
  const [teams, setTeams] = useState<MusalaTeam[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const colRef = collection(db, 'musala_teams');
    const unsubscribe = onSnapshot(
      colRef,
      (snapshot) => {
        const list: MusalaTeam[] = snapshot.docs.map(d => ({
          id: d.id,
          ...(d.data() as Omit<MusalaTeam, 'id'>)
        }));
        setTeams(list);
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'musala_teams');
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const saveTeam = async (team: MusalaTeam) => {
    const docId = team.id || 'team_' + Date.now();
    const docRef = doc(db, 'musala_teams', docId);
    await setDoc(docRef, {
      ...team,
      id: docId,
      createdAt: team.createdAt || serverTimestamp()
    }, { merge: true });
    return docId;
  };

  return { teams, loading, saveTeam };
}

export function useMusalaTasks() {
  const [tasks, setTasks] = useState<MusalaTask[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const colRef = collection(db, 'musala_tasks');
    const unsubscribe = onSnapshot(
      colRef,
      (snapshot) => {
        const list: MusalaTask[] = snapshot.docs.map(d => ({
          id: d.id,
          ...(d.data() as Omit<MusalaTask, 'id'>)
        }));
        setTasks(list);
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'musala_tasks');
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const saveTask = async (task: MusalaTask) => {
    const docId = task.id || 'task_' + Date.now();
    const docRef = doc(db, 'musala_tasks', docId);
    await setDoc(docRef, {
      ...task,
      id: docId,
      updatedAt: serverTimestamp(),
      createdAt: task.createdAt || serverTimestamp()
    }, { merge: true });
    return docId;
  };

  const updateTaskStatus = async (taskId: string, status: MusalaTask['status']) => {
    const docRef = doc(db, 'musala_tasks', taskId);
    await updateDoc(docRef, { status, updatedAt: serverTimestamp() });
  };

  return { tasks, loading, saveTask, updateTaskStatus };
}

export function useMusalaReports() {
  const [reports, setReports] = useState<MusalaProgressReport[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const colRef = collection(db, 'musala_progress_reports');
    const unsubscribe = onSnapshot(
      colRef,
      (snapshot) => {
        const list: MusalaProgressReport[] = snapshot.docs.map(d => ({
          id: d.id,
          ...(d.data() as Omit<MusalaProgressReport, 'id'>)
        }));
        setReports(list);
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'musala_progress_reports');
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const saveReport = async (report: MusalaProgressReport) => {
    const docId = report.id || 'rep_' + Date.now();
    const docRef = doc(db, 'musala_progress_reports', docId);
    await setDoc(docRef, {
      ...report,
      id: docId,
      submittedAt: report.submittedAt || serverTimestamp()
    }, { merge: true });
    return docId;
  };

  const updateReportStatus = async (reportId: string, status: 'approved' | 'rejected', validatorId: string, notes?: string) => {
    const docRef = doc(db, 'musala_progress_reports', reportId);
    await updateDoc(docRef, {
      status,
      validatorId,
      validationNotes: notes || '',
      validatedAt: serverTimestamp()
    });
  };

  return { reports, loading, saveReport, updateReportStatus };
}
