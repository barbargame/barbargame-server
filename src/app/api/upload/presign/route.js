import { NextResponse } from 'next/server';
import { verifyUserToken, verifyAdminHeader } from '@/lib/supabase';
import { createPresignedUploadUrl } from '@/lib/r2';

export async function POST(request) {
  try {
    const isAdmin = verifyAdminHeader(request);
    const user = verifyUserToken(request);

    if (!isAdmin && !user) {
      return NextResponse.json({ error: 'Tidak memiliki izin unggah.' }, { status: 401 });
    }

    const { folder, file_name, content_type } = await request.json();
    const allowedFolders = isAdmin
      ? ['products', 'digital-files', 'apk', 'chats']
      : ['reviews', 'chats'];

    const targetFolder = allowedFolders.includes(folder) ? folder : 'chats';

    if (!file_name || !content_type) {
      return NextResponse.json(
        { error: 'file_name dan content_type wajib diisi.' },
        { status: 400 }
      );
    }

    const result = await createPresignedUploadUrl(targetFolder, file_name, content_type);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}