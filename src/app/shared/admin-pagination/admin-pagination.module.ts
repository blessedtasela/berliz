import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IconsModule } from 'src/app/icons/icons.module';
import { AdminPaginationComponent } from './admin-pagination.component';

@NgModule({
  declarations: [
    AdminPaginationComponent
  ],
  imports: [
    CommonModule,
    FormsModule,
    IconsModule
  ],
  exports: [
    AdminPaginationComponent
  ]
})
export class AdminPaginationModule { }
