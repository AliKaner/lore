"use client";

import { use, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import ImageUploader from "@/components/ImageUploader";
import StoredImage from "@/components/StoredImage";
import ClassicShelf from "@/components/ClassicShelf";
import FollowButton from "@/components/FollowButton";
import { BadgeShelf } from "@/components/Badges";
import Loading from "@/components/Loading";
import NotFoundState from "@/components/NotFoundState";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { levelInfo } from "@/lib/levels";
import { useCommunityOpen } from "@/lib/community";
import { buttonPrimary, inputBase } from "@/lib/ui";
import { useT } from "@/lib/i18n";

export default function ProfilePage({
  params,
}: {
  params: Promise<{ userId: Id<"users"> }>;
}) {
  const { userId } = use(params);
  const profile = useQuery(api.users.publicProfile, { userId });
  const me = useQuery(api.users.me);
  const updateProfile = useMutation(api.users.updateProfile);
  const setAvatar = useMutation(api.files.setAvatar);
  const setWallpaper = useMutation(api.files.setWallpaper);
  const myFavoriteBooks = useQuery(
    api.social.listMyFavorites,
    me?._id === userId ? { targetType: "book" } : "skip",
  );
  const showToast = useToast();
  const communityOpen = useCommunityOpen();
  const t = useT();

  const isOwnProfile = me?._id === userId;
  const [bio, setBio] = useState<string | null>(null);
  const [savingBio, setSavingBio] = useState(false);

  if (profile === undefined) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10">
        <Loading />
      </main>
    );
  }
  if (profile === null) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10">
        <NotFoundState title={t("Bu yazar bulunamadı")} />
      </main>
    );
  }

  async function handleSaveBio(event: React.FormEvent) {
    event.preventDefault();
    setSavingBio(true);
    try {
      await updateProfile({ bio: bio ?? profile!.bio ?? "" });
      showToast(t("Kaydedildi."), "success");
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setSavingBio(false);
    }
  }

  async function handleSetAvatar(storageId: Id<"_storage">) {
    try {
      await setAvatar({ storageId });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function handleSetWallpaper(storageId: Id<"_storage">) {
    try {
      await setWallpaper({ storageId });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  const { badge, title, progressPercent } = levelInfo(profile.level, profile.xp);

  const displayName = profile.classicAuthor ?? profile.username ?? t("Yazar");
  const initial = displayName.slice(0, 1).toLocaleUpperCase("tr-TR");

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-background px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <section className="overflow-hidden rounded-3xl border border-border bg-surface shadow-[0_24px_70px_-42px_rgba(15,25,57,0.6)]">
          <div className="relative h-48 overflow-hidden sm:h-64">
            <StoredImage
              storageId={profile.wallpaperStorageId}
              alt={t("Duvar kağıdı")}
              className="h-full w-full"
              fallback={
                <div className="h-full w-full bg-[radial-gradient(circle_at_20%_20%,var(--accent-soft),transparent_42%),linear-gradient(135deg,var(--ink),var(--accent))]" />
              }
            />
            <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/10 to-transparent" />
            <div className="absolute bottom-4 left-4 rounded-full border border-white/20 bg-ink/35 px-3 py-1 text-xs font-medium tracking-[0.16em] text-white/80 backdrop-blur sm:left-6">
              {profile.classicAuthor ? t("Klasik yazar") : t("Yazar profili")}
            </div>
          </div>

          <div className="relative px-5 pb-6 sm:px-8 sm:pb-8">
            <div className="-mt-14 flex flex-col gap-5 sm:-mt-16 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex min-w-0 items-end gap-4">
                <StoredImage
                  storageId={profile.avatarStorageId}
                  alt={displayName}
                  className="h-28 w-28 shrink-0 rounded-3xl border-4 border-surface shadow-[0_16px_32px_-18px_rgba(15,25,57,0.8)] sm:h-32 sm:w-32"
                  fallback={
                    <span className="inline-flex h-28 w-28 shrink-0 items-center justify-center rounded-3xl border-4 border-surface bg-ink font-display text-5xl text-on-ink shadow-[0_16px_32px_-18px_rgba(15,25,57,0.8)] sm:h-32 sm:w-32">
                      {initial}
                    </span>
                  }
                />
                <div className="min-w-0 pb-1">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-muted">{t("Yazar profili")}</p>
                  <h1 className="truncate font-display text-3xl leading-tight sm:text-4xl">{displayName}</h1>
                  {profile.classicAuthor && profile.username && (
                    <p className="mt-1 text-sm text-muted">@{profile.username}</p>
                  )}
                </div>
              </div>
              {!profile.classicAuthor && (
                <div className="shrink-0 sm:pb-1">
                  <FollowButton userId={profile._id} />
                </div>
              )}
            </div>

            <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
              <div className="min-w-0">
                {profile.classicAuthor ? (
                  <ClassicShelf author={profile.classicAuthor} />
                ) : (
                  <div className="space-y-6">
                    {communityOpen && (
                      <section className="rounded-2xl border border-border bg-background/60 p-5">
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("Yazarlık seviyesi")}</p>
                            <p className="mt-2 font-display text-2xl">{badge} {t(title)}</p>
                          </div>
                          <span className="rounded-full bg-accent-soft px-3 py-1 text-sm font-semibold text-accent">
                            {t("Seviye {n}", { n: profile.level })}
                          </span>
                        </div>
                        <div className="mt-5 h-2 overflow-hidden rounded-full bg-border">
                          <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${progressPercent}%` }} />
                        </div>
                      </section>
                    )}

                    <section className="rounded-2xl border border-border bg-surface p-5">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <h2 className="font-display text-2xl">{t("Hakkında")}</h2>
                        {isOwnProfile && <span className="text-xs uppercase tracking-[0.14em] text-muted">{t("Düzenlenebilir")}</span>}
                      </div>
                      {isOwnProfile ? (
                        <form onSubmit={handleSaveBio} className="flex flex-col gap-3">
                          <textarea
                            value={bio ?? profile.bio ?? ""}
                            onChange={(event) => setBio(event.target.value)}
                            rows={4}
                            className={`${inputBase} resize-y bg-background text-sm`}
                            placeholder={t("Kendinden bahset…")}
                          />
                          <button disabled={savingBio} className={`${buttonPrimary} self-start rounded-full px-5`}>
                            {savingBio ? t("Kaydediliyor…") : t("Profili kaydet")}
                          </button>
                        </form>
                      ) : (
                        <p className="whitespace-pre-wrap leading-7 text-foreground/85">
                          {profile.bio || t("Bu yazar henüz kendinden bahsetmedi.")}
                        </p>
                      )}
                    </section>

                    <BadgeShelf userId={profile._id} />
                  </div>
                )}
              </div>

              <aside className="space-y-4">
                {!profile.classicAuthor && isOwnProfile && <FollowButton userId={profile._id} />}
                {communityOpen && (
                  <div className="rounded-2xl border border-border bg-background/60 p-5">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("Yazar kimliği")}</p>
                    <p className="mt-2 text-sm leading-6 text-muted">
                      {t("Yazılarını, ilerlemeni ve hikâyelerini tek bir yerde sergile.")}
                    </p>
                    {isOwnProfile && myFavoriteBooks && myFavoriteBooks.length > 0 && (
                      <div className="mt-5 border-t border-border pt-4">
                        <p className="text-2xl font-semibold tabular-nums">{myFavoriteBooks.length}</p>
                        <p className="text-sm text-muted">{t("favori kitap")}</p>
                      </div>
                    )}
                  </div>
                )}

                {isOwnProfile && (
                  <section className="rounded-2xl border border-border bg-surface p-5">
                    <div className="mb-4">
                      <p className="font-display text-2xl">{t("Profil görünümü")}</p>
                      <p className="mt-1 text-sm text-muted">{t("Profil fotoğrafını ve sahne arka planını yenile.")}</p>
                    </div>
                    <div className="space-y-4">
                      <ImageUploader
                        label={t("Profil fotoğrafı")}
                        storageId={profile.avatarStorageId}
                        onUploaded={(storageId) => void handleSetAvatar(storageId)}
                      />
                      <ImageUploader
                        label={t("Duvar kağıdı")}
                        storageId={profile.wallpaperStorageId}
                        onUploaded={(storageId) => void handleSetWallpaper(storageId)}
                      />
                    </div>
                  </section>
                )}
              </aside>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
