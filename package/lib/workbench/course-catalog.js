// Keep the old full response available for external clients.
export const publicCourse = course => ({
  ...course, versions: course.versions.map(({ directory, ...version }) => version)
});

const newestFirst = (a, b) => b.updatedAt.localeCompare(a.updatedAt);

export async function courseCatalog(store, params) {
  if (params.get('view') !== 'summary') {
    return { courses: (await store.all()).sort(newestFirst).map(publicCourse) };
  }
  const current = await store.get(params.get('current'));
  return {
    courses: store.list().sort(newestFirst).map(p=>{
      if(params.get('editor')==='1')return p;
      const {id,title,updatedAt,favorite,archived,subjectId,versionCount,run}=p;
      return {id,title,updatedAt,favorite,archived,subjectId,versionCount,run};
    }),
    currentCourse: current ? publicCourse(current) : null,
    storageNotices: store.notices
  };
}
