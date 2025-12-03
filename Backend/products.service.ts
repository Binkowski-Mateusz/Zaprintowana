import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ProductsService {
  backendUrl = "http://localhost:3000";

  constructor(private http: HttpClient) {}

  getProducts() {
    return this.http.get(`${this.backendUrl}/products`);
  }

  sendOrder(order: any) {
    return this.http.post(`${this.backendUrl}/order`, order);
  }
}