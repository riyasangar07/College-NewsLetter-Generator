import mimetypes
import os
import urllib.parse
import urllib.request

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import FileSystemStorage, Storage
from django.utils.deconstruct import deconstructible


@deconstructible
class HybridMediaStorage(Storage):
    """
    Hybrid media storage backend:
    1. Supabase Storage Bucket if SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set.
    2. PostgreSQL (UploadedMedia) when running on Vercel read-only filesystem without bucket keys.
    3. Local FileSystemStorage (MEDIA_ROOT) in local development.
    """

    def _use_supabase_bucket(self):
        return bool(os.environ.get('SUPABASE_URL') and os.environ.get('SUPABASE_SERVICE_ROLE_KEY'))

    def _use_db_storage(self):
        return bool(
            os.environ.get('VERCEL')
            or os.environ.get('DATABASE_URL')
            or os.environ.get('USE_DB_MEDIA', '').lower() in ('1', 'true', 'yes')
        )

    def _fs(self):
        return FileSystemStorage(location=settings.MEDIA_ROOT, base_url=settings.MEDIA_URL)

    def _normalize(self, name):
        return str(name).replace('\\', '/').lstrip('/')

    def _open(self, name, mode='rb'):
        norm = self._normalize(name)
        if self._use_supabase_bucket():
            url = self.url(norm)
            req = urllib.request.Request(url)
            with urllib.request.urlopen(req, timeout=15) as resp:
                return ContentFile(resp.read(), name=norm)
        if self._use_db_storage():
            from core.models import UploadedMedia
            obj = UploadedMedia.objects.filter(name=norm).first()
            if obj:
                return ContentFile(bytes(obj.content), name=norm)
        return self._fs()._open(norm, mode)

    def _save(self, name, content):
        norm = self._normalize(name)
        if hasattr(content, 'seek'):
            try:
                content.seek(0)
            except Exception:
                pass
        data = content.read()
        if isinstance(data, str):
            data = data.encode('utf-8')
        ctype = getattr(content, 'content_type', None) or mimetypes.guess_type(norm)[0] or 'application/octet-stream'

        if self._use_supabase_bucket():
            base_url = os.environ['SUPABASE_URL'].rstrip('/')
            key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
            bucket = os.environ.get('SUPABASE_STORAGE_BUCKET', 'media')
            encoded_path = urllib.parse.quote(norm, safe='/')
            endpoint = f"{base_url}/storage/v1/object/{bucket}/{encoded_path}"
            req = urllib.request.Request(
                endpoint,
                data=data,
                method='POST',
                headers={
                    'Authorization': f'Bearer {key}',
                    'apikey': key,
                    'Content-Type': ctype,
                    'x-upsert': 'true',
                },
            )
            with urllib.request.urlopen(req, timeout=20) as resp:
                if resp.status not in (200, 201):
                    raise OSError(f'Supabase Storage upload failed with HTTP {resp.status}')
            return norm

        if self._use_db_storage():
            from core.models import UploadedMedia
            UploadedMedia.objects.update_or_create(
                name=norm,
                defaults={
                    'content_type': ctype,
                    'content': data,
                    'size': len(data),
                },
            )
            return norm

        return self._fs()._save(norm, ContentFile(data, name=norm))

    def exists(self, name):
        norm = self._normalize(name)
        if self._use_supabase_bucket():
            return False
        if self._use_db_storage():
            from core.models import UploadedMedia
            if UploadedMedia.objects.filter(name=norm).exists():
                return True
            return os.path.exists(os.path.join(settings.MEDIA_ROOT, norm))
        return self._fs().exists(norm)

    def delete(self, name):
        if not name:
            return
        norm = self._normalize(name)
        if self._use_supabase_bucket():
            base_url = os.environ['SUPABASE_URL'].rstrip('/')
            key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
            bucket = os.environ.get('SUPABASE_STORAGE_BUCKET', 'media')
            encoded_path = urllib.parse.quote(norm, safe='/')
            endpoint = f"{base_url}/storage/v1/object/{bucket}/{encoded_path}"
            req = urllib.request.Request(
                endpoint,
                method='DELETE',
                headers={'Authorization': f'Bearer {key}', 'apikey': key},
            )
            try:
                urllib.request.urlopen(req, timeout=10)
            except Exception:
                pass
            return
        if self._use_db_storage():
            from core.models import UploadedMedia
            UploadedMedia.objects.filter(name=norm).delete()
            return
        self._fs().delete(norm)

    def size(self, name):
        norm = self._normalize(name)
        if self._use_db_storage():
            from core.models import UploadedMedia
            obj = UploadedMedia.objects.filter(name=norm).only('size').first()
            if obj:
                return obj.size
        return self._fs().size(norm)

    def url(self, name):
        if not name:
            return ''
        norm = self._normalize(name)
        if norm.startswith('http://') or norm.startswith('https://'):
            return norm
        if self._use_supabase_bucket():
            base_url = os.environ['SUPABASE_URL'].rstrip('/')
            bucket = os.environ.get('SUPABASE_STORAGE_BUCKET', 'media')
            encoded_path = urllib.parse.quote(norm, safe='/')
            return f"{base_url}/storage/v1/object/public/{bucket}/{encoded_path}"
        media_url = settings.MEDIA_URL.rstrip('/')
        return f"{media_url}/{norm}"
