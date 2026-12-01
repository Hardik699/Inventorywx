export async function uploadImageFiles(endpoint: string, files: File[]) {
  const failedFileNames: string[] = [];
  for (const file of files) {
    const params = new URLSearchParams({ fileName: file.name });
    const response = await fetch(`${endpoint}?${params}`, {
      method: "POST",
      headers: { "Content-Type": file.type },
      credentials: "same-origin",
      body: file,
    }).catch(() => null);
    if (!response?.ok) failedFileNames.push(file.name);
  }
  return failedFileNames;
}
