import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AvatarComponent } from './avatar.component';

describe('AvatarComponent', () => {
  let component: AvatarComponent;
  let fixture: ComponentFixture<AvatarComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [AvatarComponent] });
    fixture = TestBed.createComponent(AvatarComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('builds a data URI from the base64 photo when one is set', () => {
    component.photo = 'abc123';
    // No recognizable magic-byte prefix -- falls back to image/jpeg, same as
    // photoDataUri()'s own default. NOT 'image/*': that's not a valid
    // data-URI media type, which is exactly why some profile photos used to
    // fail to render on Safari/Firefox.
    expect(component.photoSrc).toBe('data:image/jpeg;base64,abc123');
  });

  it('falls back to initials when there is no photo', () => {
    component.photo = null;
    component.name = 'Jordan Lee';
    expect(component.photoSrc).toBeNull();
    expect(component.initials).toBe('JL');
  });

  it('initials falls back to a single letter for a one-word name, and empty for no name', () => {
    component.name = 'Cher';
    expect(component.initials).toBe('C');

    component.name = '';
    expect(component.initials).toBe('');

    component.name = undefined as any;
    expect(component.initials).toBe('');
  });

  /** GN-120: a user with no photo and no derivable name used to render a literal "?" --
   *  the owner's rule is the default person icon for a missing photo, never "?". */
  it('shows the default person icon instead of "?" when there is no photo and no name', () => {
    component.photo = null;
    component.name = '';
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent?.trim()).not.toContain('?');
    const img: HTMLImageElement | null = el.querySelector('img');
    expect(img?.src).toContain('assets/icons/user.png');
  });

  // Regression: a photo that fails to load (corrupt/invalid data) used to
  // just show a broken-image icon forever -- photoSrc stayed truthy since it
  // only checked whether a `photo` value was set, not whether it actually
  // rendered.
  it('falls back to initials once the <img> reports a load error', () => {
    component.photo = 'not-a-real-image';
    component.name = 'Jordan Lee';
    expect(component.photoSrc).toBe('data:image/jpeg;base64,not-a-real-image');

    fixture.detectChanges();
    const img: HTMLImageElement = fixture.nativeElement.querySelector('img');
    img.dispatchEvent(new Event('error'));

    expect(component.photoSrc).toBeNull();
  });

  it('gives a new photo a fresh chance after a previous one failed', () => {
    component.photo = 'bad-data';
    component.photoFailed = true;

    component.ngOnChanges({ photo: {} as any });

    expect(component.photoFailed).toBeFalse();
  });
});
