import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FooterModule } from 'src/app/footer/footer.module';
import { NavbarModule } from 'src/app/navbar/navbar.module';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatDialogModule } from '@angular/material/dialog';
import { IconsModule } from 'src/app/icons/icons.module';
import { AdminUpdateUserModalComponent } from './admin-update-user-modal/admin-update-user-modal.component';
import { AdminUpdateUserRoleModalComponent } from './admin-update-user-role-modal/admin-update-user-role-modal.component';
import { UserDetailsModalComponent } from './user-details-modal/user-details-modal.component';
import { UserHeaderComponent } from './user-header/user-header.component';
import { UserListComponent } from './user-list/user-list.component';
import { UsersComponent } from './users/users.component';
import { ImageCropperModule } from 'ngx-image-cropper';
import { AdminSearchModule } from 'src/app/shared/admin-search/admin-search.module';
import { AdminPaginationModule } from 'src/app/shared/admin-pagination/admin-pagination.module';
import { ClickablePhotoDirective } from 'src/app/shared/photo-lightbox/clickable-photo.directive';
import { SharedModule } from 'src/app/shared/shared.module';
import { UserHoverCardComponent } from 'src/app/shared/user-hover-card/user-hover-card.component';



import { LoadErrorComponent } from 'src/app/shared/load-error/load-error.component';
import { PageHeaderComponent } from 'src/app/shared/page-header/page-header.component';
@NgModule({
  declarations: [
    AdminUpdateUserModalComponent,
    AdminUpdateUserRoleModalComponent,
    UserDetailsModalComponent,
    UserHeaderComponent,
    UserListComponent,
    UsersComponent,
  ],

  imports: [
    PageHeaderComponent,
    LoadErrorComponent,
    ClickablePhotoDirective,
    SharedModule,
    UserHoverCardComponent,
    CommonModule,
    IconsModule,
    FormsModule,
    ReactiveFormsModule,
    MatDialogModule,
    FooterModule,
    NavbarModule,
    ImageCropperModule,
    AdminSearchModule,
    AdminPaginationModule,
    RouterModule.forChild([{ path: '', component: UsersComponent }])
  ]
})
export class UsersModule { }
