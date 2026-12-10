"use client";
import PlusBadge from "@/components/PlusBadge";

import { use, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import AiImageButton from "@/components/AiImageButton";
import { ImagePickButton } from "@/components/ImagePickButton";
import ProfileShelf from "@/components/ProfileShelf";
import ReadingListCard from "@/components/ReadingListCard";
import StoredImage from "@/components/StoredImage";
import ClassicShelf from "@/components/ClassicShelf";
import FollowButton from "@/components/FollowButton";
import { BadgeStack, ChallengeCard } from "@/components/Badges";
import WritingActivity from "@/components/WritingActivity";
import Loading from "@/components/Loading";
import NotFoundState from "@/components/NotFoundState";
import OwlAvatar from "@/components/OwlAvatar";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { levelInfo } from "@/lib/levels";
import { USER_TITLE_INFO } from "@/lib/userTitles";
import { useCommunityOpen } from "@/lib/community";
import { buttonPrimary, buttonQuiet, buttonSmall, card, groupGap, inputBase, pageWide, pageY } from "@/lib/ui";
import { ContentBadges } from "@/components/AdultGate";
import { useI18n, useT } from "@/lib/i18n";

// Another reader's underlines — read-only here; a visitor manages their own
// from "Alıntılar" in the header, not from someone else's profile.
function ProfileQuotes({ userId }: { userId: Id<"users"> }) {
  const quotes = useQuery(api.quotes.forUser, { userId });
  const { t } = useI18n();
  if (!quotes || quotes.length === 0) return null;
  return (
    <section className={card}>
      <h2 className="font-display text-2xl">{t("Alıntılar")}</h2>
      <ul className="mt-4 flex flex-col gap-3" data-stagger>
        {quotes.slice(0, 20).map((quote) => (
          <li key={quote._id} className="rounded-lg border border-border bg-background/60 px-4 py-3">
            {quote.quote === null ? (
              <p className="border-l-2 border-sapphire pl-3 text-sm italic text-muted">{t("+18 bir yazıdan alıntı gizlendi.")}</p>
            ) : (
              <p className="border-l-2 border-sapphire pl-3 font-display italic leading-snug">“{quote.quote}”</p>
            )}
            {quote.bookTitle && (
              <Link
                href={`/book/${quote.bookId}/chapter/${quote.chapterId}`}
                className="link-draw mt-2 block text-xs text-muted hover:text-accent"
              >
                {quote.bookTitle}
                {quote.chapterTitle ? ` · ${quote.chapterTitle}` : ""} <ContentBadges adult={quote.adult} />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// The reading lists they made public.
function ProfileLists({ userId }: { userId: Id<"users"> }) {
  const lists = useQuery(api.readingLists.publicListsByUser, { userId });
  const t = useT();
  if (!lists || lists.length === 0) return null;
  return (
    <section className={card}>
      <h2 className="font-display text-2xl">{t("Listeleri")}</h2>
      <ul className="mt-4 flex flex-col gap-4" data-stagger>
        {lists.map((list) => (
          <li key={list._id}>
            <ReadingListCard list={list} />
          </li>
        ))}
      </ul>
    </section>
  );
}

// What the team and community call them: admin, beta tester, … Given by hand
// from the dashboard, so only those who have one see a chip.
function UserTitles({ userId }: { userId: Id<"users"> }) {
  const titles = useQuery(api.userTitles.forUser, { userId });
  const t = useT();
  if (!titles || titles.length === 0) return null;
  return (
    <ul className="flex flex-wrap items-center gap-1.5">
      {titles.map((title) => (
        <li
          key={title}
          title={t(USER_TITLE_INFO[title].hint)}
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${USER_TITLE_INFO[title].tone}`}
        >
          {t(USER_TITLE_INFO[title].label)}
        </li>
      ))}
    </ul>
  );
}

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
  const [editingBio, setEditingBio] = useState(false);

  if (profile === undefined) {
    return (
      <main className={`${pageWide} ${pageY}`}>
        <Loading />
      </main>
    );
  }
  if (profile === null) {
    return (
      <main className={`${pageWide} ${pageY}`}>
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
      setEditingBio(false);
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

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-background pb-16">
      <div className="relative h-48 overflow-hidden sm:h-64">
        <StoredImage
          storageId={profile.wallpaperStorageId}
          alt={t("Duvar kağıdı")}
          className="h-full w-full"
          fallback={
            <div className="h-full w-full bg-[radial-gradient(circle_at_20%_20%,var(--accent-soft),transparent_42%),linear-gradient(135deg,var(--ink),var(--accent))]" />
          }
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/40 via-transparent to-transparent" />
        {isOwnProfile && (
          <div className="absolute right-4 top-4 flex flex-col items-end gap-3 sm:right-6 sm:flex-row sm:items-center">
            <ImagePickButton
              label={t("Duvar kağıdını değiştir")}
              onUploaded={(id) => void handleSetWallpaper(id)}
              className="rounded-full bg-ink/55 px-3.5 py-2 text-xs font-medium text-on-ink backdrop-blur transition-colors hover:bg-ink/75"
            >
              {t("Duvar kağıdını değiştir")}
            </ImagePickButton>
            <AiImageButton subject="wallpaper" />
          </div>
        )}
      </div>

      <div className={pageWide}>
        <div className="flex flex-wrap items-start gap-x-5 gap-y-3 sm:gap-x-6">
          <div className="relative -mt-12 h-24 w-24 shrink-0 sm:-mt-16 sm:h-32 sm:w-32">
            <div className="h-full w-full overflow-hidden rounded-2xl border-4 border-background bg-surface">
              <StoredImage
                storageId={profile.avatarStorageId}
                alt={displayName}
                className="h-full w-full"
                fallback={<OwlAvatar seed={profile._id} />}
              />
            </div>
            {isOwnProfile && (
              <>
                <ImagePickButton
                  label={t("Profil fotoğrafı")}
                  onUploaded={(id) => void handleSetAvatar(id)}
                  className="absolute -bottom-1.5 -right-1.5 h-9 w-9 justify-center rounded-full bg-accent text-accent-contrast shadow-sm ring-2 ring-background transition-colors hover:bg-accent-hover"
                />
                <div className="absolute -right-1.5 bottom-11">
                  <AiImageButton subject="avatar" variant="icon" />
                </div>
              </>
            )}
          </div>

          <div className="min-w-0 flex-1 pt-1 sm:pt-3">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">
              {profile.classicAuthor ? t("Klasik yazar") : t("Yazar profili")}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="min-w-0 max-w-full truncate font-display text-3xl leading-tight sm:text-4xl">{displayName}</h1>
              {!profile.classicAuthor && profile.isPlus && <PlusBadge />}
              {!profile.classicAuthor && <UserTitles userId={profile._id} />}
            </div>
            {profile.classicAuthor && profile.username && (
              <p className="mt-1 text-sm text-muted">@{profile.username}</p>
            )}
          </div>

          {!profile.classicAuthor && (
            <div className="shrink-0 pt-1 sm:pt-4">
              <FollowButton userId={profile._id} />
            </div>
          )}
        </div>

            <div className={`${groupGap} grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]`}>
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

                    {/* Your own year of writing and the month's challenge live here, on your profile. */}
                    {isOwnProfile && <WritingActivity />}

                    <section className={card}>
                      <div className="mb-4 flex items-center justify-between gap-3">
                        <h2 className="font-display text-2xl">{t("Hakkında")}</h2>
                        {isOwnProfile && !editingBio && (
                          <button
                            type="button"
                            onClick={() => setEditingBio(true)}
                            className="text-xs font-semibold uppercase tracking-[0.14em] text-accent hover:text-accent-hover"
                          >
                            {t("Düzenle")}
                          </button>
                        )}
                      </div>
                      {isOwnProfile && editingBio ? (
                        <form onSubmit={handleSaveBio} className="flex flex-col gap-3">
                          <textarea
                            autoFocus
                            value={bio ?? profile.bio ?? ""}
                            onChange={(event) => setBio(event.target.value)}
                            rows={4}
                            maxLength={1000}
                            className={`${inputBase} resize-y bg-background text-sm`}
                            placeholder={t("Kendinden bahset…")}
                          />
                          <div className="flex items-center gap-3">
                            <button disabled={savingBio} className={`${buttonPrimary} ${buttonSmall}`}>
                              {savingBio ? t("Kaydediliyor…") : t("Profili kaydet")}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBio(false);
                                setBio(profile.bio ?? "");
                              }}
                              className={`${buttonQuiet} !h-8`}
                            >
                              {t("Vazgeç")}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <p className="whitespace-pre-wrap leading-7 text-foreground/85">
                          {profile.bio || t("Bu yazar henüz kendinden bahsetmedi.")}
                        </p>
                      )}
                    </section>

                    <ProfileShelf userId={profile._id} />

                    <ProfileLists userId={profile._id} />

                    {isOwnProfile && <ChallengeCard />}

                    <ProfileQuotes userId={profile._id} />
                  </div>
                )}
              </div>

              <aside className="space-y-4">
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

                {!profile.classicAuthor && <BadgeStack userId={profile._id} />}
              </aside>
        </div>
      </div>
    </main>
  );
}
