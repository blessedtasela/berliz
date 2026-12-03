import { ChangeDetectorRef, Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { Store } from '@ngrx/store';
import { Subject, Subscription, takeUntil } from 'rxjs';
import { filter } from 'rxjs/operators';

import { ConversationSummary, Message } from 'src/app/models/message.model';
import { ComposerSendPayload } from 'src/app/messages/shared/message-composer/message-composer.component';
import { PromptModalComponent } from 'src/app/shared/prompt-modal/prompt-modal.component';
import { MyTrainerSummary } from 'src/app/models/progress-share.model';

import * as MessageActions from 'src/app/state/message/message.actions';
import {
  selectActiveConversationMessages,
  selectActiveConversationUserId,
  selectConversations,
  selectIsActivePartyTyping,
  selectLoadingConversation,
  selectMessageError,
  selectTotalUnreadCount,
} from 'src/app/state/message/message.selectors';
import { ConversationRowData } from 'src/app/messages/shared/conversation-row/conversation-row.component';

import { loadMyTrainers } from 'src/app/state/booking/booking.actions';
import { selectMyTrainers } from 'src/app/state/booking/booking.selectors';

import { loadMyConnections } from 'src/app/state/connection/connection.actions';
import { selectMyConnections } from 'src/app/state/connection/connection.selectors';
import { Connection } from 'src/app/models/connection.model';

import { selectUser } from 'src/app/state/user/user.selector';

import { SnackBarService } from 'src/app/services/snack-bar.service';
import { genericError } from 'src/validators/form-validators.module';

/** A person you can start (or already have) a conversation with -- either a booked trainer or an accepted Connection. */
interface StartableContact {
  userId: number;
  name: string;
  /** CM-05: must be live on open, before any message exists -- never populated only after a send. */
  photo?: string | null;
}

/**
 * Floating chat bubble mounted once at the app root (see app.component.html) so it
 * persists across route navigation. Reuses the exact same state/message NgRx slice
 * as MessagesMainComponent (the full-page center at /dashboard/messages) -- this is
 * a second, compact UI surface over the same data, not a second messaging feature.
 *
 * Hidden in two cases: the user turned the popup off in Settings
 * (user.messagePopupEnabled === false), or they're already on the full-page center,
 * which would otherwise stack a redundant second chat UI on screen and fight over
 * the same shared "active conversation" state (the full page clears it on destroy).
 */
@Component({
    selector: 'app-message-popup',
    templateUrl: './message-popup.component.html',
    styleUrls: ['./message-popup.component.css'],
    standalone: false
})
export class MessagePopupComponent implements OnInit, OnDestroy {

  popupEnabled = true;
  onMessagesPage = false;

  open = false;
  view: 'list' | 'thread' = 'list';

  // Mirrors ScrollToTopComponent's own show threshold (no shared state between
  // the two -- they're independent siblings mounted in different places) so the
  // bubble/panel can lift out of the way once that button appears in the same corner.
  raised = false;

  /** Scroll handler kept OUTSIDE Angular's zone -- this component is mounted at
   *  the app root, so an in-zone window:scroll listener ran a full app-wide
   *  change-detection pass on every scroll event. We only re-enter the zone on
   *  the rare frame `raised` actually flips. */
  private onScroll = (): void => {
    const raised = window.scrollY > 2000;
    if (raised !== this.raised) {
      this.zone.run(() => {
        this.raised = raised;
        this.cdr.markForCheck();
      });
    }
  };

  conversations: ConversationSummary[] = [];
  unreadCount = 0;
  myTrainers: MyTrainerSummary[] = [];
  connections: Connection[] = [];

  /**
   * Derived once whenever `conversations` / `myTrainers` / `connections`
   * change — NOT a getter. As a getter it was rebuilt (new arrays + Sets)
   * 3-4× on every change-detection pass and, feeding a `*ngFor` with no
   * trackBy, forced Angular to tear down and rebuild every row + avatar each
   * tick — which re-decodes each base64 avatar. With the popup open during
   * any CD churn (the window:scroll HostListener alone makes every scroll a
   * full-app CD) that pegs the renderer and crashes the tab on mobile.
   */
  startableContacts: StartableContact[] = [];
  activeContact: ConversationRowData & { role: string } = { userId: 0, name: 'Conversation', role: '', deleted: false };

  activeUserId: number | null = null;
  activeMessages: Message[] = [];
  loadingConversation = false;
  activePartyTyping = false;

  /** Set by a bubble's "Reply"/"Edit" action; consumed by the composer, one active at a time. */
  replyTo: Message | null = null;
  editingMessage: Message | null = null;

  private subscriptions: Subscription[] = [];
  private destroy$ = new Subject<void>();

  constructor(
    private store: Store,
    private router: Router,
    private snackBar: SnackBarService,
    private dialog: MatDialog,
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
  ) { }

  ngOnInit(): void {
    this.zone.runOutsideAngular(() =>
      window.addEventListener('scroll', this.onScroll, { passive: true }));

    this.store.dispatch(MessageActions.loadConversations());
    this.store.dispatch(loadMyTrainers());
    this.store.dispatch(loadMyConnections());

    this.onMessagesPage = this.router.url.startsWith('/dashboard/messages');

    this.subscriptions.push(
      this.router.events.pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntil(this.destroy$)
      ).subscribe(e => this.onMessagesPage = e.urlAfterRedirects.startsWith('/dashboard/messages')),

      this.store.select(selectUser).pipe(takeUntil(this.destroy$))
        .subscribe(user => this.popupEnabled = user?.messagePopupEnabled !== false),

      this.store.select(selectConversations).pipe(takeUntil(this.destroy$)).subscribe(c => { this.conversations = c; this.recomputeContacts(); }),
      this.store.select(selectTotalUnreadCount).pipe(takeUntil(this.destroy$)).subscribe(n => this.unreadCount = n),
      this.store.select(selectMyTrainers).pipe(takeUntil(this.destroy$)).subscribe(t => { this.myTrainers = t; this.recomputeContacts(); }),
      this.store.select(selectMyConnections).pipe(takeUntil(this.destroy$)).subscribe(c => { this.connections = c; this.recomputeContacts(); }),
      this.store.select(selectActiveConversationUserId).pipe(takeUntil(this.destroy$)).subscribe(id => { this.activeUserId = id; this.recomputeActiveContact(); }),
      this.store.select(selectActiveConversationMessages).pipe(takeUntil(this.destroy$)).subscribe(m => this.activeMessages = m),
      this.store.select(selectLoadingConversation).pipe(takeUntil(this.destroy$)).subscribe(l => this.loadingConversation = l),
      this.store.select(selectIsActivePartyTyping).pipe(takeUntil(this.destroy$)).subscribe(t => this.activePartyTyping = t),
      this.store.select(selectMessageError).pipe(takeUntil(this.destroy$)).subscribe(error => {
        if (error) this.snackBar.openSnackBar(error || genericError, 'error');
      }),
    );
  }

  ngOnDestroy(): void {
    window.removeEventListener('scroll', this.onScroll);
    this.destroy$.next();
    this.destroy$.complete();
    this.subscriptions.forEach(s => s.unsubscribe());
  }

  /** trackBy so rows (and their avatars) are reused across CD instead of
   *  torn down and rebuilt every tick. */
  trackByUserId = (_: number, x: { userId: number }) => x.userId;
  trackByConversationUserId = (_: number, c: ConversationSummary) => c.otherUserId;
  trackByMessageId = (_: number, m: Message) => m.id;

  private recomputeContacts(): void {
    const existingIds = new Set(this.conversations.map(c => c.otherUserId));

    const fromTrainers: StartableContact[] = this.myTrainers
      .filter(t => t.type === 'trainer' && t.userId != null && !existingIds.has(t.userId))
      .map(t => ({ userId: t.userId as number, name: t.name, photo: t.photo }));

    const fromConnections: StartableContact[] = this.connections
      .filter(c => !existingIds.has(c.otherUserId))
      .map(c => ({ userId: c.otherUserId, name: c.otherUserName, photo: c.otherUserPhoto }));

    const seen = new Set<number>();
    this.startableContacts = [...fromTrainers, ...fromConnections].filter(c => {
      if (seen.has(c.userId)) return false;
      seen.add(c.userId);
      return true;
    });
    this.recomputeActiveContact();
  }

  togglePopup(): void {
    this.open = !this.open;
  }

  /** The small X in the panel header -- closes for this session only, does not touch the Settings preference. */
  closePopup(): void {
    this.open = false;
  }

  openConversation(otherUserId: number): void {
    this.store.dispatch(MessageActions.loadConversation({ otherUserId }));
    this.store.dispatch(MessageActions.markConversationRead({ otherUserId }));
    this.view = 'thread';
    this.replyTo = null;
    this.editingMessage = null;
  }

  /**
   * Starting a brand-new thread is just opening a conversation that happens to
   * have zero messages yet -- see messages-main.component.ts's startConversation
   * for the full explanation of the bug this replaced (only the component's
   * own local activeUserId was set, never the store's activeConversationUserId,
   * so a first message posted successfully but never appeared in the sender's
   * own thread).
   */
  startConversation(contact: StartableContact): void {
    this.openConversation(contact.userId);
  }

  backToList(): void {
    this.view = 'list';
  }

  send(payload: ComposerSendPayload): void {
    if (this.activeUserId == null) return;
    this.store.dispatch(MessageActions.sendMessage({
      request: {
        recipientId: this.activeUserId,
        body: payload.body,
        replyToMessageId: payload.replyToMessageId,
        attachmentUrl: payload.attachmentUrl,
        attachmentName: payload.attachmentName,
        attachmentMime: payload.attachmentMime,
        attachmentSize: payload.attachmentSize,
      }
    }));
  }

  setTyping(typing: boolean): void {
    if (this.activeUserId == null) return;
    this.store.dispatch(MessageActions.setTyping({ otherUserId: this.activeUserId, typing }));
  }

  startReply(message: Message): void {
    this.editingMessage = null;
    this.replyTo = message;
  }

  cancelReply(): void {
    this.replyTo = null;
  }

  startEdit(message: Message): void {
    this.replyTo = null;
    this.editingMessage = message;
  }

  cancelEdit(): void {
    this.editingMessage = null;
  }

  saveEdit(payload: { messageId: number; body: string }): void {
    this.editingMessage = null;
    this.store.dispatch(MessageActions.editMessage({
      messageId: payload.messageId,
      request: { recipientId: this.activeUserId ?? 0, body: payload.body }
    }));
  }

  /** Unsending is irreversible and easy to hit by accident on a hover action -- confirm first. */
  unsend(messageId: number): void {
    const dialogRef = this.dialog.open(PromptModalComponent, {
      data: {
        message: 'unsend this message? Everyone in the conversation will see "Message unsent" instead.',
        confirmation: true,
        disableClose: true,
      },
    });

    dialogRef.componentInstance.onEmitStatusChange.subscribe(() => {
      this.store.dispatch(MessageActions.deleteMessage({ messageId }));
      dialogRef.close();
    });
  }

  isMine(message: Message): boolean {
    return message.senderId !== this.activeUserId;
  }

  /** The id of the sender's own most recent message in the open thread -- drives the "Seen" receipt. */
  get lastMineMessageId(): number | null {
    for (let i = this.activeMessages.length - 1; i >= 0; i--) {
      if (this.isMine(this.activeMessages[i])) return this.activeMessages[i].id;
    }
    return null;
  }

  /** The open thread's other party, as a display row -- from the conversation list, else the startable-contacts list. */
  private recomputeActiveContact(): void {
    const convo = this.conversations.find(c => c.otherUserId === this.activeUserId);
    if (convo) {
      this.activeContact = { userId: convo.otherUserId, name: convo.otherUserName, photo: convo.otherUserPhoto, role: convo.otherUserRole, deleted: convo.otherUserDeleted };
      return;
    }
    // A startable contact is never a deleted account -- that list is built from live
    // trainers/bookings/connections, so there's nothing to check here.
    const contact = this.startableContacts.find(c => c.userId === this.activeUserId);
    this.activeContact = { userId: this.activeUserId ?? 0, name: contact?.name ?? 'Conversation', photo: contact?.photo ?? null, role: '', deleted: false };
  }

  goToFullPage(): void {
    this.open = false;
    this.router.navigate(['/dashboard/messages']);
  }
}
