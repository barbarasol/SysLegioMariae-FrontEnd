import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FrequenciaPublica } from './frequencia-publica';

describe('FrequenciaPublica', () => {
  let component: FrequenciaPublica;
  let fixture: ComponentFixture<FrequenciaPublica>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FrequenciaPublica],
    }).compileComponents();

    fixture = TestBed.createComponent(FrequenciaPublica);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
