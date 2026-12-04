import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FrequenciaRecepcao } from './frequencia-recepcao';

describe('FrequenciaRecepcao', () => {
  let component: FrequenciaRecepcao;
  let fixture: ComponentFixture<FrequenciaRecepcao>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FrequenciaRecepcao],
    }).compileComponents();

    fixture = TestBed.createComponent(FrequenciaRecepcao);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
