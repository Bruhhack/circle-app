'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Profile } from '@/lib/types';
import { reverseGeocodeName } from '@/lib/geo';
import { X, Upload, MapPin } from 'lucide-react';

interface EditProfileModalProps {
  profile: Profile;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export default function EditProfileModal({
  profile,
  onClose,
  onSaved,
}: EditProfileModalProps) {
  const supabase = createClient();
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio || '');
  const [locationName, setLocationName] = useState(profile.location_name || '');
  const [lat, setLat] = useState<number | null>(profile.lat);
  const [lng, setLng] = useState<number | null>(profile.lng);

  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string>(
    profile.avatar_url ||
      `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
        profile.display_name
      )}`
  );

  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] || null;
    setAvatarFile(f);
    if (f) {
      setAvatarPreview(URL.createObjectURL(f));
    }
  }

  function handleUseGPS() {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const newLat = pos.coords.latitude;
        const newLng = pos.coords.longitude;
        setLat(newLat);
        setLng(newLng);
        const name = await reverseGeocodeName(newLat, newLng);
        setLocationName(name);
        setLocating(false);
      },
      (geoErr) => {
        setError(geoErr.message || 'Unable to get GPS location.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const cleanUsername = username
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '')
        .slice(0, 24);

      if (!cleanUsername) {
        throw new Error('Username must contain letters or numbers.');
      }

      let finalAvatarUrl = profile.avatar_url;

      if (avatarFile) {
        const ext = avatarFile.name.split('.').pop() || 'jpg';
        const path = `${profile.id}/avatars/${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('media')
          .upload(path, avatarFile, { upsert: true });
        if (upErr) throw upErr;
        const { data: urlData } = supabase.storage.from('media').getPublicUrl(path);
        finalAvatarUrl = urlData.publicUrl;
      }

      const { error: updateErr } = await supabase
        .from('profiles')
        .update({
          display_name: displayName.trim() || cleanUsername,
          username: cleanUsername,
          bio: bio.trim(),
          avatar_url: finalAvatarUrl,
          location_name: locationName.trim() || 'Nearby',
          lat,
          lng,
          location_updated_at: new Date().toISOString(),
        })
        .eq('id', profile.id);

      if (updateErr) throw updateErr;

      await onSaved();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update profile';
      if (msg.toLowerCase().includes('unique') || msg.toLowerCase().includes('duplicate')) {
        setError('That username is already taken. Please choose another.');
      } else {
        setError(msg);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 800 }}>Edit Profile</h2>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Update how nearby friends see you on Circle
            </p>
          </div>
          <button
            type="button"
            className="btn-outline btn-outline-sm"
            onClick={onClose}
            aria-label="Close edit profile"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <img
              className="avatar avatar-lg"
              src={avatarPreview}
              alt={displayName}
              style={{ width: 64, height: 64 }}
            />
            <label
              htmlFor="edit-avatar-input"
              className="btn-red btn-red-sm"
              style={{ cursor: 'pointer' }}
            >
              <Upload size={14} />
              Change Photo
              <input
                id="edit-avatar-input"
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
            </label>
          </div>

          <div>
            <label className="label" htmlFor="edit-display-name">
              Display Name
            </label>
            <input
              id="edit-display-name"
              className="input"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="label" htmlFor="edit-username">
              Username
            </label>
            <input
              id="edit-username"
              className="input"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="label" htmlFor="edit-bio">
              Bio
            </label>
            <textarea
              id="edit-bio"
              className="input"
              rows={2}
              placeholder="Tell neighbors what you're into..."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />
          </div>

          <div>
            <label className="label" htmlFor="edit-location-name">
              Neighborhood / Area
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="edit-location-name"
                className="input"
                type="text"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                placeholder="Bandra West"
              />
              <button
                type="button"
                className="btn-outline btn-outline-sm"
                onClick={handleUseGPS}
                disabled={locating}
              >
                <MapPin size={14} color="var(--red)" />
                {locating ? 'Locating...' : 'GPS'}
              </button>
            </div>
          </div>

          {error && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--red-soft)',
                border: '1px solid var(--red-border)',
                color: '#b91c1c',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button
              type="button"
              className="btn-outline"
              onClick={onClose}
              style={{ flex: 1 }}
            >
              Cancel
            </button>
            <button
              id="save-profile-btn"
              type="submit"
              className="btn-red"
              disabled={saving}
              style={{ flex: 1.4 }}
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
